import { afterEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const writable = vi.hoisted(() => vi.fn());
vi.mock('./db.js', () => ({ getDbPool: () => ({ query }) }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: writable }));
vi.mock('./secretBox.js', () => ({ encryptionConfigured: () => true, openSecret: () => 'secret', sealSecret: () => 'sealed' }));

import {
  deleteAssistantProvider,
  probeAssistantProvider,
  refreshProviderModels,
  retestAssistantProvider,
  saveAssistantProvider,
  setProviderOptions,
} from './assistant.js';

const owner = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
} as const;

afterEach(() => {
  query.mockReset();
  writable.mockReset();
  writable.mockResolvedValue(null);
});

describe('Assistant provider workspace authorization', () => {
  it('does not treat a foreign provider ID as a new provider during save', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    const fetcher = vi.fn();

    const result = await saveAssistantProvider(owner, {
      id: 'foreign-provider',
      kind: 'openai_compatible',
      label: 'Foreign provider',
      baseUrl: 'https://api.example.test/v1',
      key: 'provider-secret',
    }, fetcher as typeof fetch);

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where workspace_id = $1'),
      ['workspace-a'],
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not retest, probe or refresh a provider from another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    const fetcher = vi.fn();

    await expect(retestAssistantProvider(owner, { id: 'foreign-provider' }, fetcher as typeof fetch))
      .resolves.toMatchObject({ status: 404 });
    query.mockClear();
    await expect(probeAssistantProvider(owner, { id: 'foreign-provider', modelId: 'model-a' }, fetcher as typeof fetch))
      .resolves.toMatchObject({ status: 404 });
    query.mockClear();
    await expect(refreshProviderModels(owner, { id: 'foreign-provider' }, fetcher as typeof fetch))
      .resolves.toMatchObject({ status: 404 });

    expect(fetcher).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where workspace_id = $1'),
      ['workspace-a'],
    );
  });

  it('cannot change options on a provider from another workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await setProviderOptions(owner, {
      id: 'foreign-provider',
      enabled: false,
      allowFallback: false,
    });

    expect(result.status).toBe(404);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where id = $1 and workspace_id = $2'),
      ['foreign-provider', 'workspace-a', false, false],
    );
  });

  it('does not delete a provider outside the caller workspace', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    const result = await deleteAssistantProvider(owner, { id: 'foreign-provider' });

    expect(result.status).toBe(200);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('where id = $1 and workspace_id = $2'),
      ['foreign-provider', 'workspace-a'],
    );
  });
});
