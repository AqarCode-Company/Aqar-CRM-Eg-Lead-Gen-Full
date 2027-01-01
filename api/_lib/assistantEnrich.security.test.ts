import { afterEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
const enrich = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ query }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));
vi.mock('./webTools.js', () => ({
  enrichFromWebsite: enrich,
  newSession: () => ({}),
}));

import { enrichCompanyFromWebsite } from './assistant.js';

const owner = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
} as const;

afterEach(() => {
  query.mockReset();
  writable.mockReset();
  enrich.mockReset();
  writable.mockResolvedValue(null);
});

describe('Assistant company enrichment workspace authorization', () => {
  it('does not fetch a company website from another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await enrichCompanyFromWebsite(owner, { companyId: 'foreign-company' });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where id = $1 and workspace_id = $2 and is_deleted = false'),
      ['foreign-company', 'workspace-a'],
    );
    expect(enrich).not.toHaveBeenCalled();
  });

  it('refuses enrichment in a read-only workspace before reading company data', async () => {
    writable.mockResolvedValue({ status: 403, body: { error: 'Workspace is read-only.' } });

    const result = await enrichCompanyFromWebsite(owner, { companyId: 'company-a' });

    expect(result.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
    expect(enrich).not.toHaveBeenCalled();
  });
});
