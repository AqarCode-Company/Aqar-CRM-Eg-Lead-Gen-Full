/**
 * Reads the Vercel deployment for one commit, so the workflow can hand the
 * decision in fallback-decision.mjs a status and the real failure text.
 *
 * Kept separate from the decision because this half does I/O and the decision
 * half must stay pure and testable.
 */

const DEFAULT_API = 'https://api.vercel.com';

/**
 * @param {{ token: string, projectId?: string, teamId?: string, sha: string, fetchImpl?: typeof fetch }} options
 * @returns {Promise<Array<{ uid: string, url: string, status: string, createdAt: number, messages: string[] }>>}
 */
export async function listDeploymentsForCommit({ token, projectId, teamId, sha, apiBase = DEFAULT_API, fetchImpl = fetch }) {
  if (!token) throw new Error('VERCEL_TOKEN is not set');
  if (!sha) throw new Error('A commit SHA is required');

  const url = new URL('/v6/deployments', apiBase);
  url.searchParams.set('limit', '20');
  if (projectId) url.searchParams.set('projectId', projectId);
  if (teamId) url.searchParams.set('teamId', teamId);
  // Vercel records the commit on the deployment's meta; the filter is exact.
  url.searchParams.set('meta-githubCommitSha', sha);

  const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw new Error(`Vercel returned ${response.status} listing deployments`);
  }
  const body = await response.json();
  const deployments = Array.isArray(body?.deployments) ? body.deployments : [];

  return deployments.map((deployment) => ({
    uid: String(deployment.uid ?? ''),
    url: String(deployment.url ?? ''),
    status: String(deployment.readyState ?? deployment.state ?? ''),
    createdAt: Number(deployment.createdAt ?? 0),
    messages: [deployment.errorMessage, deployment.readyStateReason, deployment.errorCode, deployment.errorStep]
      .filter((value) => typeof value === 'string' && value.trim().length > 0),
  }));
}

/**
 * Picks the deployment that decides this run: the newest one for the commit.
 * A newer success is exactly the case where nothing should happen.
 */
export function newestDeployment(deployments) {
  if (!Array.isArray(deployments) || deployments.length === 0) return null;
  return [...deployments].sort((a, b) => b.createdAt - a.createdAt)[0];
}
