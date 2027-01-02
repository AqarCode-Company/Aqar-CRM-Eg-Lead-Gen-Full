import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const handleDbAction = vi.fn(async (action: string) => ({ status: 200, body: { action } }));
vi.mock('../_lib/db.js', () => ({ handleDbAction }));
vi.mock('../_lib/ipRateLimit.js', () => ({ enforceIpRateLimit: vi.fn(async () => true) }));

const root = path.resolve(__dirname, '..', '..');

function functionFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('_') || entry.name.endsWith('.test.ts')) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? functionFiles(full) : full.endsWith('.ts') ? [full] : [];
  });
}

describe('the deploy layout', () => {
  it('stays under the Vercel Hobby limit of 12 functions per deployment', () => {
    const files = functionFiles(path.join(root, 'api'));
    expect(files.length).toBeLessThan(12);
  });

  it('routes every action the client calls through the one db function', () => {
    const db = fs.readFileSync(path.join(root, 'api/_lib/db.ts'), 'utf8');
    const handled = new Set(
      [...db.slice(db.indexOf('export async function handleDbAction')).matchAll(/case '([a-z-]+)':/g)].map((m) => m[1]),
    );
    const called = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes('.test.')) {
          const text = fs.readFileSync(full, 'utf8');
          for (const m of text.matchAll(/(?:callApi|dbCall|callDb)(?:<[^()]*>)?\(\s*'([a-z-]+)'/g)) called.add(m[1]);
          for (const m of text.matchAll(/\/api\/db\/([a-z-]+)/g)) called.add(m[1]);
        }
      }
    };
    walk(path.join(root, 'apps'));
    walk(path.join(root, 'packages'));
    expect(called.size).toBeGreaterThan(20);
    const missing = [...called].filter((name) => !handled.has(name));
    expect(missing).toEqual([]);
  });

  it('dispatches by the route parameter, and falls back to the URL', async () => {
    const { default: handler } = await import('../db/[action]');
    const run = async (req: Record<string, unknown>) => {
      let sent: { status: number; body: string } = { status: 0, body: '' };
      const res = { statusCode: 0, setHeader() {}, end(body: string) { sent = { status: this.statusCode, body }; } };
      await handler({ method: 'POST', headers: {}, body: {}, ...req } as never, res as never);
      return sent;
    };
    expect(JSON.parse((await run({ query: { action: 'competitor-compare' } })).body).action).toBe('competitor-compare');
    expect(JSON.parse((await run({ url: '/api/db/assistant-skills?x=1' })).body).action).toBe('assistant-skills');
    expect((await run({ method: 'GET', query: { action: 'query' } })).status).toBe(405);
  });
});
