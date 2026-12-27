import type { Pool, PoolClient } from 'pg';

/**
 * Run a unit of constraint DDL that a suite running in parallel can deadlock with.
 *
 * Several integration suites drop a foreign key, insert a row the constraint would have refused,
 * and add the constraint back. Dropping and adding a constraint takes an ACCESS EXCLUSIVE lock on
 * the table, and adding a foreign key also locks the table it references, so two suites that touch
 * the same two tables in opposite order can deadlock. That is what happened to
 * `api/_lib/jobs.integration.test.ts` in CI: `alter table crm.job_items drop constraint` deadlocked
 * against a suite working on `crm.jobs`, and the run failed on a test that had nothing to do with
 * the change under test.
 *
 * A deadlock is not a defect in the test's logic, it is a scheduling collision, so the answer is to
 * make the unit retryable rather than to serialise the whole suite. Each attempt runs in its own
 * transaction with a `lock_timeout`, so a collision fails fast instead of waiting, and a rollback
 * puts the dropped constraint back before the next attempt: PostgreSQL's DDL is transactional, so a
 * retry can never leave the schema half-changed or insert the row twice.
 *
 * The default timeout stays under PostgreSQL's one second `deadlock_timeout`. When the two collide,
 * this side then steps back before the server looks for a deadlock and picks a victim, which could be
 * the other suite's plain `delete`, and that one has no retry.
 *
 * Only a deadlock (`40P01`) or a lock that timed out (`55P03`) is retried. Anything else is a real
 * failure and is thrown on the first attempt.
 */
export const DEADLOCK_DETECTED = '40P01';
export const LOCK_NOT_AVAILABLE = '55P03';

const RETRYABLE = new Set([DEADLOCK_DETECTED, LOCK_NOT_AVAILABLE]);

export interface ConstraintRetryOptions {
  /** Total attempts, including the first. */
  attempts?: number;
  /** How long one attempt waits for its lock before giving up and retrying. */
  lockTimeoutMs?: number;
  /** Injected so a test does not have to wait. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withConstraintRetry<T>(
  pool: Pick<Pool, 'connect'>,
  work: (client: PoolClient) => Promise<T>,
  options: ConstraintRetryOptions = {},
): Promise<T> {
  const attempts = options.attempts ?? 10;
  const lockTimeoutMs = options.lockTimeoutMs ?? 400;
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local lock_timeout = '${lockTimeoutMs}ms'`);
      const result = await work(client);
      await client.query('commit');
      return result;
    } catch (error) {
      // Roll back before deciding: the attempt may have dropped a constraint or inserted a row, and
      // a retry has to start from the schema it found.
      await client.query('rollback').catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (!code || !RETRYABLE.has(code)) throw error;
      lastError = error;
      // Say so, once per retry: a silent retry turns a real contention problem into a suite that is
      // merely slow, and the next person to read a CI log should be able to see it happened.
      if (attempt < attempts) {
        console.warn(
          `withConstraintRetry: attempt ${attempt} of ${attempts} hit ${code}; retrying after a rollback`,
        );
        await sleep(Math.min(50 * 2 ** (attempt - 1), 400));
      }
    } finally {
      client.release();
    }
  }

  throw lastError;
}
