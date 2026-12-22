import { describe, expect, it } from 'vitest';
import { DEADLOCK_DETECTED, LOCK_NOT_AVAILABLE, withConstraintRetry } from './support/constraintDdl';

/**
 * The retry that keeps a constraint drop-and-re-add from failing a run on a scheduling collision.
 *
 * These cases run against a fake pool, so they prove the mechanism rather than the outcome: that a
 * deadlock and a lock timeout are retried, that a real error is not, that every attempt is its own
 * transaction with a `lock_timeout`, and that a failed attempt is rolled back before the next one
 * starts. The outcome, that the suite survives real contention, is what the CI runs show.
 */
type Failure = { code?: string } | undefined;

function fakePool(failures: Failure[]) {
  const attempts: Array<{ queries: string[]; released: boolean }> = [];
  const pool = {
    async connect() {
      const record = { queries: [] as string[], released: false };
      attempts.push(record);
      const failure = failures[attempts.length - 1];
      const client = {
        async query(sql: string) {
          record.queries.push(sql);
          // The work callback is the statement after the two transaction openers.
          if (record.queries.length === 3 && failure) throw failure;
          return { rows: [] };
        },
        release() {
          record.released = true;
        },
      };
      return client;
    },
  };
  return { pool: pool as never, attempts };
}

const noSleep = async () => undefined;

describe('withConstraintRetry', () => {
  it('returns the work result on the first attempt when nothing contends', async () => {
    const { pool, attempts } = fakePool([]);
    const result = await withConstraintRetry(pool, async (client) => {
      await client.query('alter table crm.job_items drop constraint job_items_workspace_job_fk');
      return 'done';
    }, { sleep: noSleep });

    expect(result).toBe('done');
    expect(attempts).toHaveLength(1);
    expect(attempts[0].queries).toEqual([
      'begin',
      "set local lock_timeout = '2000ms'",
      'alter table crm.job_items drop constraint job_items_workspace_job_fk',
      'commit',
    ]);
    expect(attempts[0].released).toBe(true);
  });

  it('retries a deadlock and then succeeds', async () => {
    const { pool, attempts } = fakePool([{ code: DEADLOCK_DETECTED }, { code: DEADLOCK_DETECTED }]);
    const result = await withConstraintRetry(pool, async (client) => {
      await client.query('alter table crm.job_items drop constraint job_items_workspace_job_fk');
      return 'done';
    }, { sleep: noSleep });

    expect(result).toBe('done');
    expect(attempts).toHaveLength(3);
    // Each failed attempt rolled back, so the dropped constraint is back before the next try.
    expect(attempts[0].queries).toContain('rollback');
    expect(attempts[1].queries).toContain('rollback');
    expect(attempts[2].queries.at(-1)).toBe('commit');
    expect(attempts.every((attempt) => attempt.released)).toBe(true);
  });

  it('retries a lock that timed out, which is the other way the same collision appears', async () => {
    const { pool, attempts } = fakePool([{ code: LOCK_NOT_AVAILABLE }]);
    const result = await withConstraintRetry(pool, async (client) => {
      await client.query('alter table crm.job_items drop constraint job_items_workspace_job_fk');
      return 'done';
    }, { sleep: noSleep });

    expect(result).toBe('done');
    expect(attempts).toHaveLength(2);
  });

  it('throws a real error on the first attempt instead of retrying it', async () => {
    const { pool, attempts } = fakePool([{ code: '23503' }]);
    await expect(
      withConstraintRetry(pool, async (client) => {
        await client.query('alter table crm.job_items drop constraint job_items_workspace_job_fk');
        return 'done';
      }, { sleep: noSleep }),
    ).rejects.toMatchObject({ code: '23503' });

    expect(attempts).toHaveLength(1);
    expect(attempts[0].queries).toContain('rollback');
    expect(attempts[0].queries).not.toContain('commit');
  });

  it('gives up after the attempt limit and throws the last collision', async () => {
    const { pool, attempts } = fakePool([
      { code: DEADLOCK_DETECTED },
      { code: DEADLOCK_DETECTED },
      { code: DEADLOCK_DETECTED },
    ]);
    await expect(
      withConstraintRetry(pool, async (client) => {
        await client.query('alter table crm.job_items drop constraint job_items_workspace_job_fk');
        return 'done';
      }, { attempts: 3, sleep: noSleep }),
    ).rejects.toMatchObject({ code: DEADLOCK_DETECTED });

    expect(attempts).toHaveLength(3);
    expect(attempts.every((attempt) => attempt.released)).toBe(true);
  });

  it('sets the lock timeout it was given, so a wait cannot hang the suite', async () => {
    const { pool, attempts } = fakePool([]);
    await withConstraintRetry(pool, async (client) => {
      await client.query('alter table crm.job_items drop constraint job_items_workspace_job_fk');
      return 'done';
    }, { lockTimeoutMs: 250, sleep: noSleep });

    expect(attempts[0].queries[1]).toBe("set local lock_timeout = '250ms'");
  });
});
