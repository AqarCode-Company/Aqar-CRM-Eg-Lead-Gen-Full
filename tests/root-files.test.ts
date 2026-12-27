import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * The repository root holds what a tool looks for there, and nothing else.
 *
 * Each entry says who reads it. A new one needs a reason of the same kind; a document, a report, a
 * one-off script or a tool's own configuration has a folder: docs/, scripts/, .github/ or firebase/.
 */
const ROOT: Record<string, string> = {
  '.agents': 'skills, where the coding agents look for them',
  '.claude': 'the review agents, where Claude Code looks for them',
  '.codex': 'hooks, where Codex looks for them',
  '.env.example': 'the list of environment variables, beside the .env it is copied to',
  '.github': 'workflows, templates and the contribution, conduct and security documents',
  '.gitignore': 'Git',
  '.oxlintrc.json': 'Oxlint, for apps/ and packages/',
  'AGENTS.md': 'the coding agents read it first',
  'CHANGELOG.md': 'people, who look for it beside the README',
  LICENSE: 'GitHub',
  'README.md': 'GitHub',
  api: 'Vercel turns this folder into functions',
  apps: 'the applications',
  cloudflare: 'what builds the applications for Cloudflare, with its own lockfile',
  db: 'the schema and its migrations',
  docs: 'the documents',
  e2e: 'the browser journeys',
  firebase: 'the Firestore rules, their linter and the auth emulator',
  ops: 'the alert rules',
  'package.json': 'pnpm',
  packages: 'the shared packages',
  'pnpm-lock.yaml': 'pnpm',
  'pnpm-workspace.yaml': 'pnpm',
  public: 'the output folder of the API project on Vercel',
  scripts: 'the checks and the maintenance commands',
  'server.ts': 'the API on Node, for development and the browser journeys',
  tests: 'the suites of the repository itself, and the load tests',
  'tsconfig.json': 'TypeScript, for the root and for api/ on Vercel',
  'tsconfig.server.json': 'TypeScript, for api/, server.ts and worker/',
  'vercel.json': 'Vercel, for the API project',
  'vitest.config.ts': 'Vitest',
  worker: 'the API on Cloudflare',
  'wrangler.jsonc': 'Cloudflare builds run wrangler from the root',
};

describe('the repository root', () => {
  it('holds only what a tool looks for there', () => {
    const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
    const entries = [...new Set(tracked.map((file) => file.split('/')[0]))].sort();
    expect(entries).toEqual(Object.keys(ROOT).sort());
  });
});
