import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
// Normalise line endings so multi-line source markers match on a CRLF checkout too.
const readSource = (relativePath: string) =>
  readFileSync(join(ROOT, relativePath), 'utf8').replace(/\r\n/g, '\n');
const dbSource = readSource(join('api', '_lib', 'db.ts'));
const seedSource = readSource(join('src', 'services', 'seedService.ts'));
const appSource = readSource(join('src', 'App.tsx'));
const htmlSource = readSource('index.html');
const shellSource = readSource(join('src', 'components', 'layout', 'AppShell.tsx'));
const vercelDbHandler = readSource(join('api', 'db', '[action].ts'));
const localServer = readSource('server.ts');

function functionBody(source: string, start: string, end: string): string {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  expect(startIndex, `missing function marker: ${start}`).toBeGreaterThanOrEqual(0);
  expect(endIndex, `missing end marker: ${end}`).toBeGreaterThan(startIndex);
  return source.slice(startIndex, endIndex);
}

describe('the dashboard reference fan-out', () => {
  // Last night's failure, in the shape it had: the dashboard asked for six reference sets as six
  // parallel `query` requests (twelve across its two consumers). Cold, every one of them paid the
  // whole function path and they queued on the same pool; the slowest outlived its socket and the
  // screen showed nothing. One request answers all six, and this is the guard that keeps it one.
  const services = [
    join('src', 'services', 'crmService.ts'),
    join('apps', 'crm-sales', 'features', 'crm', 'crmService.ts'),
    join('apps', 'growth-operations', 'features', 'crm', 'crmService.ts'),
  ];

  it('reads every reference set in one request', () => {
    for (const service of services) {
      const source = readSource(service);
      const body = functionBody(source, 'export async function fetchReferenceData(', '// =====');

      expect(body, `${service} still reads a set on its own`).not.toContain('getDocs(');
      expect(body.match(/'reference-data'/g) ?? [], `${service} batches the read`).toHaveLength(1);
    }
  });

  it('answers the batched read from one statement, scoped to the caller', () => {
    const handler = functionBody(dbSource, 'async function runReferenceData(', 'async function runCount(');
    expect(handler.match(/client\.query/g) ?? []).toHaveLength(1);
    expect(handler).toContain('[user.uid]');
    const sets = functionBody(dbSource, 'const REFERENCE_SETS = [', 'async function runReferenceData(');
    for (const collection of ['sectors', 'countries', 'regions', 'pipelineStages', 'sources', 'tags']) {
      expect(sets).toContain(`collection: '${collection}'`);
    }
  });

  it('keeps the per-collection query action for the callers that want one set', () => {
    expect(dbSource).toContain("case 'query':");
    expect(dbSource).toContain('async function runQuery(');
  });
});

describe('authenticated CRM read-path performance guards', () => {
  it('performs explicit workspace bootstrap upserts in one database round trip', () => {
    const bootstrap = functionBody(
      dbSource,
      'async function ensureWorkspace(',
      '// ---------------------------------------------------------------------------\n// Operations',
    );
    expect(bootstrap.match(/client\.query\(/g)).toHaveLength(1);
    expect(bootstrap).toContain('with ensured_user as');
    expect(bootstrap).toContain('returning id');
    expect(bootstrap).toContain('insert into crm.workspaces');
  });

  it('does not provision or upsert workspace rows inside read handlers', () => {
    const handlers = [
      functionBody(dbSource, 'async function runQuery(', 'async function runGet('),
      functionBody(dbSource, 'async function runGet(', 'async function runCount('),
      functionBody(dbSource, 'async function runCount(', 'export interface WriteOp'),
    ];

    for (const handler of handlers) {
      expect(handler).not.toContain('ensureWorkspace(');
      // Every read remains scoped to the authenticated identity, not a client-supplied owner.
      expect(handler).toContain('user.uid');
    }
  });

  it('keeps tenant scope in each SQL read after removing write-side bootstrap work', () => {
    const queryHandler = functionBody(dbSource, 'async function runQuery(', 'async function runGet(');
    const getHandler = functionBody(dbSource, 'async function runGet(', 'async function runCount(');
    const countHandler = functionBody(dbSource, 'async function runCount(', 'export interface WriteOp');

    expect(queryHandler).toContain('t.${scope} = $1');
    expect(getHandler).toContain('t.${scope} = $1');
    expect(countHandler).toContain('t.${scope} = $1');
  });

  it('uses one workspace snapshot instead of rereading after create and seed', () => {
    const bootstrap = functionBody(
      seedSource,
      'export async function ensureWorkspaceAndSeed(',
      'async function seedReferenceCollections(',
    );

    expect(bootstrap.match(/getDoc\(wsRef\)/g)).toHaveLength(1);
    expect(bootstrap).not.toContain('currentSnap');
    expect(bootstrap).not.toContain('finalSnap');
    expect(bootstrap).toContain('seedReferenceCollections(ownerId)');
    expect(bootstrap).toContain('CURRENT_SEED_VERSION');
  });

  it('coalesces concurrent cold Firebase token verification', () => {
    const authSection = functionBody(
      dbSource,
      'const tokenCache =',
      'export async function authenticateRequest(',
    );
    expect(authSection).toContain('tokenVerificationInFlight');
    expect(authSection).toContain('if (inFlight) return inFlight');
    expect(authSection).toContain('tokenVerificationInFlight.delete(idToken)');
  });


  it('exposes aggregate DB API timing without caching private responses', () => {
    expect(vercelDbHandler).toContain("res.setHeader('Cache-Control', 'no-store')");
    expect(vercelDbHandler).toContain("res.setHeader('Server-Timing', `dbapi;dur=");
    expect(localServer).toContain("res.setHeader('Server-Timing', `dbapi;dur=");
  });

  it('keeps CRM service code out of the statically loaded application shell', () => {
    expect(shellSource).not.toContain(
      "import { fetchNotifications, searchGlobalRecords, type GlobalSearchResult, type NotificationSnapshot } from '../../services/crmService'",
    );
    expect(shellSource).toContain("import type { GlobalSearchResult, NotificationSnapshot } from '../../services/crmService'");
    expect(shellSource).toContain("await import('../../services/crmService')");
  });

  it('renders the Opportunities page heading while reference data is pending', () => {
    const pendingReferences = functionBody(
      appSource,
      '{!refs ? (',
      '          {route === \'dashboard\' && (',
    );
    expect(pendingReferences).toContain("t('opportunities.title')");
    expect(pendingReferences).toContain("t('opportunities.subtitle')");
    expect(pendingReferences).toContain('crm-page-title');
    expect(pendingReferences).toContain('<RouteLoadingFallback />');
  });

  it('preloads the Arabic semibold face used by the shared page title', () => {
    const titleStyles = readFileSync(
      join(ROOT, 'packages', 'ui', 'src', 'styles', 'primitives.css'),
      'utf8',
    );
    expect(titleStyles).toMatch(/\.crm-page-title\s*\{[^}]*font-weight:\s*var\(--font-weight-semibold\)/);
    expect(htmlSource).toContain('ibm-plex-sans-arabic-600-arabic');
    expect(htmlSource).toContain("link.as = 'font'");
  });

  it('mounts the authenticated shell before API and reference-data completion', () => {
    const bootstrap = functionBody(
      appSource,
      'const ws = await ensureWorkspaceAndSeed(',
      '      } catch (err) {',
    );
    expect(bootstrap.indexOf('setWorkspace(ws)')).toBeGreaterThanOrEqual(0);
    expect(bootstrap.indexOf('setWorkspace(ws)')).toBeLessThan(
      bootstrap.indexOf('await fetchReferenceData(user.uid)'),
    );
    expect(appSource.indexOf('const provisionalWorkspace')).toBeLessThan(
      appSource.indexOf('const ws = await ensureWorkspaceAndSeed('),
    );
    expect(appSource).toContain("import('./services/seedService')");
    expect(appSource).toContain("import('./services/crmService')");
    expect(appSource).not.toContain("import { fetchReferenceData } from './services/crmService'");
    expect(appSource).toContain("const { fetchReferenceData } = await import('./services/crmService')");
    expect(appSource).toContain('setWorkspace(provisionalWorkspace)');
    expect(appSource).toContain('if (!workspace || workspace.ownerId !== user.uid)');
    expect(appSource).toContain('{!refs ? (');
    expect(appSource).toContain('{quickAddOpen && refs && (');
  });
});
