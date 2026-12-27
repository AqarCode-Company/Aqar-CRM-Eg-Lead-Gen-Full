import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageAddress, readResults, searchQueries } from './webSearch';

describe('what is asked and what is kept', () => {
  it('asks in both languages and names nothing but the market and the place', () => {
    const queries = searchQueries({ ar: 'فنادق', en: 'Hotels' }, { ar: 'الأقصر مصر', en: 'Luxor Egypt' });
    expect(queries).toHaveLength(8);
    expect(queries.every(({ query }) => query.includes('فنادق الأقصر مصر') || query.includes('Hotels Luxor Egypt'))).toBe(true);
  });

  it('keeps web addresses only, without campaign tags', () => {
    expect(pageAddress('https://a.example/p?id=2&utm_source=x#top')).toBe('https://a.example/p?id=2');
    expect(pageAddress('javascript:alert(1)')).toBeNull();
    expect(pageAddress('https://user:pass@a.example/')).toBeNull();
    expect(pageAddress(undefined)).toBeNull();
  });

  it('drops weak and repeated results, and an answer in another shape', () => {
    const row = { url: 'https://www.a.example/x', title: ' A \n page ', content: 'text', score: 0.8, published_date: 'not a date' };
    expect(readResults('news', { results: [row, { ...row, url: `${row.url}#again` }, { ...row, url: 'https://b.example', score: 0.1 }, null] })).toEqual([
      { kind: 'news', url: row.url, title: 'A page', extract: 'text', publisher: 'a.example', publishedAt: null },
    ]);
    expect(readResults('news', { error: 'no' })).toEqual([]);
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('web search for a study (PostgreSQL)', () => {
  const ws = `web-${randomUUID()}`;
  const other = `web-other-${randomUUID()}`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  const stranger = { uid: other, email: `${other}@example.invalid`, emailVerified: true };
  const scope = { market: `${ws}-hotels`, place: `${ws}-eg:south` };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let search: typeof import('./webSearch');
  let status = 200;
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    if (status !== 200) return new Response('{}', { status });
    const { query } = JSON.parse(String(init.body)) as { query: string };
    const slug = encodeURIComponent(query);
    return Response.json({
      results: [
        { url: `https://found.example/${slug}`, title: `About ${query}`, content: 'An extract', score: 0.9 },
        { url: 'https://held.example/report', title: 'Already held', content: '', score: 0.9 },
      ],
    });
  });
  const run = (body: object = scope, as = user) => search.webSearchRun(as, body, fetcher as unknown as typeof fetch);
  const waiting = async (as = user, body: object = scope) =>
    (await search.webSearchResults(as, body)).body as {
      configured: boolean; runsLeft: number; lastRunAt: string | null; results: { id: string; url: string; kind: string }[];
    };

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    search = await import('./webSearch');
    for (const { uid, email } of [user, stranger]) {
      await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [uid, email]);
    }
    await pool.query(`insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')`, [scope.market, ws]);
    await pool.query(
      `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')`,
      [`${ws}-eg`, ws],
    );
    await pool.query(`insert into crm.evidence_sources (id, workspace_id, url, title) values ($1, $2, 'https://held.example/report', 'Mine')`, [
      `${ws}-held`, ws,
    ]);
  });
  beforeEach(async () => {
    vi.stubEnv('TAVILY_API_KEY', 'test-key');
    status = 200;
    fetcher.mockClear();
    await pool.query('delete from crm.assistant_proposals where workspace_id = $1', [ws]);
    await pool.query('delete from crm.audit_logs where workspace_id = $1', [ws]);
    await pool.query("delete from crm.evidence_sources where workspace_id = $1 and url <> 'https://held.example/report'", [ws]);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, other]]);
    await pool.end();
  });

  it('keeps new pages as proposals and leaves the library alone', async () => {
    expect((await run()).body).toEqual({ added: 8, failedSearches: 0 });
    const sent = JSON.parse(String(fetcher.mock.calls[0][1].body));
    expect(sent).toMatchObject({ country: 'egypt', search_depth: 'basic' });
    expect(sent.query).toContain('فنادق جنوب مصر');

    const state = await waiting();
    expect(state).toMatchObject({ configured: true, runsLeft: 3 });
    expect(state.results).toHaveLength(8);
    expect(state.results.some(({ url }) => url.includes('held.example'))).toBe(false);
    const sources = await pool.query('select id from crm.evidence_sources where workspace_id = $1', [ws]);
    expect(sources.rowCount).toBe(1);
    // The assistant's desk has its own rules, and none of them fits these.
    const { listProposals, decideProposal } = await import('./assistant');
    expect((await listProposals(user, {})).body).toMatchObject({ proposals: [] });
    expect((await decideProposal(user, { id: state.results[0].id, decision: 'approved' })).status).toBe(404);
  });

  it('files a kept page as a source, drops the other, and proposes neither again', async () => {
    await run();
    const [first, second] = (await waiting()).results;
    expect((await search.webSearchDecide(user, { ids: [first.id], decision: 'keep' })).body).toEqual({ decided: 1 });
    expect((await search.webSearchDecide(user, { ids: [second.id], decision: 'drop' })).status).toBe(200);
    const kept = await pool.query('select source_type, fetched_at, notes from crm.evidence_sources where workspace_id = $1 and url = $2', [ws, first.url]);
    expect(kept.rows[0]).toMatchObject({ notes: 'An extract', fetched_at: expect.any(Date) });
    expect((await pool.query('select 1 from crm.evidence_sources where workspace_id = $1 and url = $2', [ws, second.url])).rowCount).toBe(0);
    const logged = await pool.query(`select action from crm.audit_logs where workspace_id = $1 and action like 'web_result%' order by action`, [ws]);
    expect(logged.rows.map(({ action }) => action)).toEqual(['web_result_dropped', 'web_result_kept']);

    await pool.query(`update crm.audit_logs set created_at = now() - interval '1 hour' where workspace_id = $1`, [ws]);
    expect((await run()).body).toMatchObject({ added: 0 });
    expect((await waiting()).results).toHaveLength(6);
  });

  it('decides all of the named results or none', async () => {
    await run();
    const [first, second] = (await waiting()).results;
    await search.webSearchDecide(user, { ids: [first.id], decision: 'drop' });
    expect((await search.webSearchDecide(user, { ids: [first.id, second.id], decision: 'keep' })).body).toMatchObject({ code: 'already_decided' });
    expect((await waiting()).results).toHaveLength(7);
  });

  it('spends one run when two tabs ask at once, and four in a day', async () => {
    const both = await Promise.all([run(), run()]);
    expect(both.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(fetcher).toHaveBeenCalledTimes(8);
    for (let index = 0; index < 3; index += 1) {
      await pool.query(`update crm.audit_logs set created_at = created_at - interval '1 hour' where workspace_id = $1`, [ws]);
      expect((await run()).status).toBe(200);
    }
    await pool.query(`update crm.audit_logs set created_at = created_at - interval '1 hour' where workspace_id = $1`, [ws]);
    expect(await run()).toMatchObject({ status: 429, body: { code: 'search_daily_limit' } });
  });

  it('gives a run back when no search answered, and says why', async () => {
    status = 401;
    expect(await run()).toMatchObject({ status: 502, body: { code: 'search_key_refused' } });
    status = 432;
    expect(await run()).toMatchObject({ body: { code: 'search_quota' } });
    status = 500;
    expect(await run()).toMatchObject({ body: { code: 'search_unavailable' } });
    expect(await waiting()).toMatchObject({ runsLeft: 4, lastRunAt: null });
    status = 200;
    expect((await run()).status).toBe(200);
  });

  it('calls nothing without a key, a market, or for another workspace', async () => {
    expect(await run({ market: '', place: '' })).toMatchObject({ status: 400 });
    expect(await run({ ...scope, place: 'nowhere' })).toMatchObject({ body: { code: 'bad_place' } });
    expect(await run(scope, stranger)).toMatchObject({ body: { code: 'bad_market' } });
    vi.stubEnv('TAVILY_API_KEY', '');
    expect(await run()).toMatchObject({ status: 409, body: { code: 'search_not_configured' } });
    expect(await waiting()).toMatchObject({ configured: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('shows and decides nothing across workspaces', async () => {
    await run();
    const { results } = await waiting();
    expect((await waiting(stranger)).results).toEqual([]);
    expect((await search.webSearchDecide(stranger, { ids: [results[0].id], decision: 'keep' })).status).toBe(409);
  });
});
