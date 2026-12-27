import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { pageError, pageFigures } from './pageRereads';

describe('pageFigures', () => {
  it('reads one price the same in either language and on either side of its currency', () => {
    expect(pageFigures('Starter: EGP 12,000')).toEqual(['12000 EGP']);
    expect(pageFigures('الباقة ١٢٬٠٠٠ جنيه')).toEqual(['12000 EGP']);
    expect(pageFigures('12,000.00 ج.م')).toEqual(['12000 EGP']);
    expect(pageFigures('E£12,000 a year')).toEqual(['12000 EGP']);
  });

  it('keeps each figure once, in a fixed order, with percentages', () => {
    expect(pageFigures('US$99 then $99, commission 15% or ١٥٪, was 120 USD')).toEqual(['120 USD', '15%', '99 USD']);
  });

  it('leaves out numbers that are not money', () => {
    expect(pageFigures('Call 01001234567, 24 rooms, 100 جم, since 2019, version 2.5')).toEqual([]);
  });
});

it('says why a page could not be read', () => {
  const failed = { ok: false as const, url: 'https://a.example', detail: '' };
  expect(pageError({ ...failed, reason: 'http', status: 410 })).toBe('gone');
  expect(pageError({ ...failed, reason: 'robots' })).toBe('refused');
  expect(pageError({ ...failed, reason: 'http', status: 500 })).toBe('no_answer');
});

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('reading cited pages again (PostgreSQL)', () => {
  const ws = `reread-${randomUUID()}`;
  const other = `reread-other-${randomUUID()}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  const pricePage = 'https://rival.example/prices';
  const report = 'https://report.example/2026';
  const DAY = 24 * 3_600_000;
  let clock = Date.parse('2026-12-27T01:00:00Z');
  let pages: Record<string, string | number> = {};
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    const page = pages[url];
    if (page === undefined) throw new Error('no answer');
    return typeof page === 'number'
      ? new Response('', { status: page })
      : new Response(`<p>${page}</p>`, { headers: { 'content-type': 'text/html' } });
  });
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let rereads: typeof import('./pageRereads');
  let research: typeof import('./research');

  const run = async () => {
    const { newSession } = await import('./webTools');
    fetcher.mockClear();
    return rereads.rereadDuePages(
      newSession({ fetcher: fetcher as unknown as typeof fetch, hostCheck: async () => true, sleep: async () => {}, now: () => clock }),
      ws,
    );
  };
  const waiting = async () =>
    ((await rereads.pageChanges(user)).body as {
      pages: { url: string; before: string[]; now: string[]; records: { kind: string; name: string | null }[] }[];
    }).pages;
  const opened = () => fetcher.mock.calls.map(([url]) => String(url)).filter((url) => !url.endsWith('/robots.txt'));

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    rereads = await import('./pageRereads');
    research = await import('./research');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)', [
      ws, user.email, other, `${other}@example.invalid`,
    ]);
    await pool.query(
      `insert into crm.competitors (id, workspace_id, display_name, normalized_name) values ($1, $2, 'Rival', 'rival')`,
      [`${ws}-rival`, ws],
    );
    await pool.query(
      `insert into crm.competitor_pricing_observations (id, workspace_id, competitor_id, package_name, amount_min, currency, source_url, observed_at)
       values ($1, $2, $3, 'Gold', 9000, 'EGP', $4, '2026-01-01'), ($5, $2, $3, 'Gold', 12000, 'EGP', $4, '2026-12-01')`,
      [`${ws}-old`, ws, `${ws}-rival`, pricePage, `${ws}-new`],
    );
    await pool.query(
      `insert into crm.evidence_sources (id, workspace_id, url, title) values ($1, $2, $3, 'Rival prices'), ($4, $2, $5, 'Report'), ($6, $7, $3, 'Theirs')`,
      [`${ws}-s1`, ws, pricePage, `${ws}-s2`, report, `${other}-s1`, other],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('records what a page shows on the first read, and marks nothing', async () => {
    pages = { [pricePage]: 'Gold EGP 12,000', [report]: 'Commission 15%' };
    expect(await run()).toEqual({ read: 2, changed: 0, failed: 0 });
    expect(opened().sort()).toEqual([report, pricePage].sort());
    expect(await waiting()).toEqual([]);
  });

  it('does not open a page twice in one day', async () => {
    clock += 3_600_000;
    expect(await run()).toEqual({ read: 0, changed: 0, failed: 0 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('marks a changed page once for everything that cites it, and changes no price', async () => {
    clock += DAY;
    pages[pricePage] = 'Gold EGP 14,500';
    expect(await run()).toEqual({ read: 2, changed: 1, failed: 0 });
    expect(await waiting()).toEqual([
      expect.objectContaining({
        url: pricePage, before: ['12000 EGP'], now: ['14500 EGP'],
        records: [expect.objectContaining({ kind: 'price', name: 'Rival · Gold' }), expect.objectContaining({ kind: 'source', name: 'Rival prices' })],
      }),
    ]);
    const amount = await pool.query('select amount_min from crm.competitor_pricing_observations where id = $1', [`${ws}-new`]);
    expect(Number(amount.rows[0].amount_min)).toBe(12000);
    const brief = (await research.researchBrief(user, {})).body as { competitors: { changedPrice: number } };
    expect(brief.competitors.changedPrice).toBe(1);
  });

  it('keeps the mark when the page stops answering, and says why', async () => {
    clock += DAY;
    pages = { [pricePage]: 404 };
    expect(await run()).toEqual({ read: 0, changed: 0, failed: 2 });
    expect(await waiting()).toHaveLength(1);
    const errors = await pool.query('select id, page_error from crm.evidence_sources where workspace_id = $1 order by id', [ws]);
    expect(errors.rows.map((row) => row.page_error)).toEqual(['gone', 'no_answer']);
  });

  it('stops marking the page once a person has looked, and keeps other workspaces out of it', async () => {
    const stranger = { ...user, uid: `${other}-nobody` };
    expect((await rereads.pageChangeReview(stranger, { url: pricePage })).status).toBe(404);
    expect(await rereads.pageChangeReview(user, { url: pricePage })).toMatchObject({ status: 200 });
    expect(await waiting()).toEqual([]);
    const theirs = await pool.query('select page_changed_at from crm.evidence_sources where id = $1', [`${other}-s1`]);
    expect(theirs.rows[0].page_changed_at).not.toBeNull();
    const logged = await pool.query(`select entity from crm.audit_logs where workspace_id = $1 and action = 'page_change_reviewed'`, [ws]);
    expect(logged.rows.length).toBe(3);
    clock += DAY;
    pages = { [pricePage]: 'Gold EGP 14,500', [report]: 'Commission 15%' };
    expect((await run()).read).toBe(2);
    expect(await waiting()).toEqual([]);
  });

  it('drops the mark by itself when the page goes back to what it was', async () => {
    clock += DAY;
    pages[report] = 'Commission 18%';
    await run();
    expect((await waiting()).map((page) => page.url)).toEqual([report]);
    clock += DAY;
    pages[report] = 'Commission 15%';
    await run();
    expect(await waiting()).toEqual([]);
  });

  it('forgets what the old page showed when a source is given another address', async () => {
    const { evidenceSourceSave } = await import('./evidence');
    expect((await evidenceSourceSave(user, { id: `${ws}-s2`, url: 'https://report.example/2027' })).status).toBe(200);
    const row = await pool.query('select page_figures, page_checked_at from crm.evidence_sources where id = $1', [`${ws}-s2`]);
    expect(row.rows[0]).toEqual({ page_figures: null, page_checked_at: null });
  });
});
