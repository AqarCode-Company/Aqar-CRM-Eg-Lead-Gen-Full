import { describe, expect, it, vi } from 'vitest';
import { decideFallback, readFailureMessages } from '../scripts/deploy/fallback-decision.mjs';
import { listDeploymentsForCommit, newestDeployment } from '../scripts/deploy/vercel-deployment.mjs';
import { latestVercelCommitStatus, vercelStatusAsDeployment } from '../scripts/deploy/github-vercel-status.mjs';

/**
 * The three cases the fallback must get right, plus the edges that make it safe.
 * The one that matters most is the third: a broken build must never be covered
 * by a green deploy on the other host.
 */
describe('decideFallback', () => {
  it('does nothing when the Vercel deployment succeeded', () => {
    const decision = decideFallback({ status: 'READY', messages: [] });
    expect(decision.action).toBe('stop');
    // A green deploy says nothing to anyone: no warning on every push.
    expect(decision.notify).toBe(false);
    expect(decision.reason).toMatch(/succeeded/i);
  });

  it('deploys to Cloudflare when Vercel failed on its deployment limit', () => {
    const decision = decideFallback({
      status: 'ERROR',
      messages: ['Deployment rate limited — retry in 24 hours'],
    });
    expect(decision.action).toBe('deploy-cloudflare');
    expect(decision.matchedOn).toBeTruthy();
    expect(decision.notify).toBe(false);
  });

  it('stops and reports when the build itself failed', () => {
    const decision = decideFallback({
      status: 'ERROR',
      messages: ['Command "pnpm run build" exited with 1'],
    });
    expect(decision.action).toBe('stop');
    expect(decision.notify).toBe(true);
    expect(decision.reason).toMatch(/real defect/i);
  });

  it('refuses the fallback when a build failure and a limit phrase appear together', () => {
    const decision = decideFallback({
      status: 'ERROR',
      messages: ['Deployment rate limited — retry in 24 hours', 'Build failed: module not found: @aqar/ui'],
    });
    expect(decision.action).toBe('stop');
    expect(decision.blockedBy).toBeTruthy();
  });

  it('does not fall back on a failure with no text', () => {
    const decision = decideFallback({ status: 'ERROR', messages: [] });
    expect(decision.action).toBe('stop');
    expect(decision.reason).toMatch(/no failure text/i);
  });

  it('does not fall back on a cancelled deployment', () => {
    const decision = decideFallback({ status: 'CANCELED', messages: [] });
    expect(decision.action).toBe('stop');
  });

  it('does not decide while the deployment is still running', () => {
    const decision = decideFallback({ status: 'BUILDING', messages: [] });
    expect(decision.action).toBe('stop');
    expect(decision.reason).toMatch(/not a failure/i);
  });

  it('does not fall back on an unrelated failure', () => {
    const decision = decideFallback({ status: 'ERROR', messages: ['Invalid vercel.json configuration'] });
    expect(decision.action).toBe('stop');
    expect(decision.reason).toMatch(/not the deployment limit/i);
  });

  it('matches the limit wording without depending on the dash or the number of hours', () => {
    for (const message of [
      'Deployment rate limited - retry in 24 hours',
      'Deployment rate limited — retry in 24 hours',
      'Deployment rate limited. Retry in 6 hours',
      'Too many deployments created recently',
    ]) {
      expect(decideFallback({ status: 'ERROR', messages: [message] }).action).toBe('deploy-cloudflare');
    }
  });
});

describe('readFailureMessages', () => {
  it('collects every field that can carry the reason, and ignores empty ones', () => {
    expect(
      readFailureMessages({
        errorMessage: 'Deployment rate limited — retry in 24 hours',
        readyStateReason: '',
        errorCode: 'DEPLOYMENT_QUOTA_EXCEEDED',
        errorStep: undefined,
      }),
    ).toEqual(['Deployment rate limited — retry in 24 hours', 'DEPLOYMENT_QUOTA_EXCEEDED']);
  });
});

describe('listDeploymentsForCommit', () => {
  it('asks Vercel for this commit and normalises the answer', async () => {
    const fetchImpl = vi.fn(async (_url: URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        deployments: [
          {
            uid: 'dpl_1',
            url: 'aqar-crm-abc.vercel.app',
            readyState: 'ERROR',
            createdAt: 100,
            errorMessage: 'Deployment rate limited — retry in 24 hours',
          },
        ],
      }),
    }));

    const result = await listDeploymentsForCommit({
      token: 'token',
      projectId: 'prj_1',
      sha: '79f8a27',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const requested = String(fetchImpl.mock.calls[0][0]);
    expect(requested).toContain('meta-githubCommitSha=79f8a27');
    expect(requested).toContain('projectId=prj_1');
    expect(result).toEqual([
      {
        uid: 'dpl_1',
        url: 'aqar-crm-abc.vercel.app',
        status: 'ERROR',
        createdAt: 100,
        messages: ['Deployment rate limited — retry in 24 hours'],
      },
    ]);
  });

  it('throws instead of guessing when Vercel answers with an error', async () => {
    const fetchImpl = vi.fn(async (_url: URL, _init?: RequestInit) => ({ ok: false, status: 403, json: async () => ({}) }));
    await expect(
      listDeploymentsForCommit({ token: 'token', sha: 'abc', fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow(/403/);
  });
});

describe('Vercel GitHub commit status fallback', () => {
  it('reads only the newest status posted by the Vercel app', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => [
        {
          context: 'Vercel',
          state: 'failure',
          description: 'Deployment rate limited — retry in 24 hours.',
          target_url: 'https://vercel.com/mostafa-said7s-projects?upgradeToPro=build-rate-limit',
          created_at: '2026-12-22T18:28:20Z',
          creator: { login: 'vercel[bot]' },
        },
        {
          context: 'Vercel',
          state: 'success',
          description: 'Old deployment succeeded',
          target_url: 'https://vercel.com/',
          created_at: '2026-12-22T17:00:00Z',
          creator: { login: 'vercel[bot]' },
        },
        {
          context: 'Vercel',
          state: 'failure',
          description: 'A different integration',
          target_url: '',
          created_at: '2026-12-22T19:00:00Z',
          creator: { login: 'someone-else[bot]' },
        },
        {
          context: 'CI',
          state: 'failure',
          description: 'Tests failed',
          target_url: '',
          created_at: '2026-12-22T20:00:00Z',
          creator: { login: 'vercel[bot]' },
        },
      ],
    }));

    const status = await latestVercelCommitStatus({
      token: 'github-token',
      repository: 'Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full',
      sha: 'abc123',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(String(fetchImpl.mock.calls[0][0])).toContain('/commits/abc123/statuses?per_page=100&page=1');
    expect(status).toEqual({
      state: 'failure',
      description: 'Deployment rate limited — retry in 24 hours.',
      targetUrl: 'https://vercel.com/mostafa-said7s-projects?upgradeToPro=build-rate-limit',
      createdAt: Date.parse('2026-12-22T18:28:20Z'),
    });
  });

  it('searches later status pages when the first 100 statuses have no Vercel result', async () => {
    const unrelated = Array.from({ length: 100 }, (_, index) => ({
      context: 'CI',
      state: 'success',
      description: `Unrelated status ${index}`,
      created_at: '2026-12-22T18:00:00Z',
      creator: { login: 'github-actions[bot]' },
    }));
    const fetchImpl = vi.fn(async (url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => new URL(url).searchParams.get('page') === '1'
        ? unrelated
        : [{
            context: 'Vercel',
            state: 'failure',
            description: 'Deployment rate limited — retry in 24 hours.',
            target_url: 'https://vercel.com/project',
            created_at: '2026-12-22T17:00:00Z',
            creator: { login: 'vercel[bot]' },
          }],
    }));

    const status = await latestVercelCommitStatus({
      token: 'github-token',
      repository: 'Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full',
      sha: 'abc123',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain('page=2');
    expect(status?.creator).toBeUndefined();
    expect(status?.description).toBe('Deployment rate limited — retry in 24 hours.');
  });

  it('maps the Vercel quota status into the shared fail-closed classifier input', () => {
    const deployment = vercelStatusAsDeployment({
      state: 'failure',
      description: 'Deployment rate limited — retry in 24 hours.',
      targetUrl: 'https://vercel.com/project',
      createdAt: 100,
    });
    if (!deployment) throw new Error('Expected Vercel status to map to a deployment');

    expect(deployment).toEqual({
      uid: 'github-vercel-status',
      url: 'https://vercel.com/project',
      status: 'ERROR',
      createdAt: 100,
      messages: ['Deployment rate limited — retry in 24 hours.'],
    });
    expect(decideFallback(deployment)).toMatchObject({ action: 'deploy-cloudflare', notify: false });
  });

  it('does not use another provider or context as Vercel evidence', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => [
        {
          context: 'Vercel',
          state: 'failure',
          description: 'Deployment rate limited — retry in 24 hours.',
          created_at: '2026-12-22T18:28:20Z',
          creator: { login: 'untrusted-app[bot]' },
        },
      ],
    }));
    await expect(
      latestVercelCommitStatus({
        token: 'github-token',
        repository: 'Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full',
        sha: 'abc123',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).resolves.toBeNull();
  });

  it('fails closed when GitHub cannot provide commit statuses', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: false,
      status: 403,
      json: async () => [],
    }));
    await expect(
      latestVercelCommitStatus({
        token: 'github-token',
        repository: 'Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full',
        sha: 'abc123',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/403/);
  });
});

describe('newestDeployment', () => {
  it('picks the newest deployment for the commit', () => {
    expect(
      newestDeployment([
        { uid: 'old', createdAt: 1 },
        { uid: 'new', createdAt: 5 },
      ])?.uid,
    ).toBe('new');
  });

  it('returns null when there is nothing to judge', () => {
    expect(newestDeployment([])).toBeNull();
    expect(newestDeployment(undefined as never)).toBeNull();
  });
});
