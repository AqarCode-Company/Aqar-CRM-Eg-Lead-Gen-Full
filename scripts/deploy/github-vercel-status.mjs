/**
 * Reads the Vercel GitHub commit status for one commit. Vercel publishes its
 * deployment result here even when a quota refusal has no deployment object in
 * the Vercel deployments API.
 */

const VERCEL_STATUS_CONTEXT = 'Vercel';
const VERCEL_STATUS_ACTOR = 'vercel[bot]';

/**
 * @param {{ token: string, repository: string, sha: string, fetchImpl?: typeof fetch }} input
 * @returns {Promise<{state: string, description: string, targetUrl: string, createdAt: number} | null>}
 */
export async function latestVercelCommitStatus({ token, repository, sha, fetchImpl = fetch }) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  if (!repository || !/^[^/]+\/[^/]+$/.test(repository)) throw new Error('A GitHub repository owner/name is required');
  if (!sha) throw new Error('A commit SHA is required');

  const statuses = [];
  for (let page = 1; ; page += 1) {
    const response = await fetchImpl(
      `https://api.github.com/repos/${repository}/commits/${encodeURIComponent(sha)}/statuses?per_page=100&page=${page}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );
    if (!response.ok) throw new Error(`GitHub returned ${response.status} reading commit statuses`);

    const pageStatuses = await response.json();
    if (!Array.isArray(pageStatuses)) throw new Error('GitHub returned an invalid commit status list');
    statuses.push(...pageStatuses);
    if (pageStatuses.length < 100) break;
  }

  const latest = statuses
    .filter((status) => status.context === VERCEL_STATUS_CONTEXT && status.creator?.login === VERCEL_STATUS_ACTOR)
    .sort((a, b) => Date.parse(b.created_at ?? '') - Date.parse(a.created_at ?? ''))[0];

  if (!latest) return null;
  const createdAt = Date.parse(latest.created_at ?? '');
  return {
    state: String(latest.state ?? ''),
    description: String(latest.description ?? ''),
    targetUrl: String(latest.target_url ?? ''),
    createdAt: Number.isFinite(createdAt) ? createdAt : 0,
  };
}

/**
 * Convert GitHub's Vercel status into the deployment shape consumed by the
 * shared fallback classifier.
 */
export function vercelStatusAsDeployment(status) {
  if (!status) return null;
  const state = status.state.toLowerCase();
  const mappedState =
    state === 'success' ? 'READY' :
    state === 'failure' || state === 'error' ? 'ERROR' :
    state === 'pending' ? 'BUILDING' :
    state.toUpperCase();
  return {
    uid: 'github-vercel-status',
    url: status.targetUrl,
    status: mappedState,
    createdAt: status.createdAt,
    messages: status.description ? [status.description] : [],
  };
}
