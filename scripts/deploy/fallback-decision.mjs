/**
 * The decision behind the deployment fallback: given what Vercel said about a
 * deployment for one commit, should this repository deploy to Cloudflare instead?
 *
 * This lives in a script with tests rather than inline in the workflow because
 * the rule is the whole risk. A fallback that fires on the wrong failure hides a
 * broken build behind a green deploy on another host, which is worse than no
 * fallback at all. So the rule is explicit, ordered, and tested:
 *
 *   1. Only a failed deployment can trigger a fallback. Success, cancelled,
 *      queued and in-progress all mean "do nothing".
 *   2. A failed deployment triggers a fallback only when the failure text matches
 *      Vercel's deployment-limit wording.
 *   3. If any build-failure signal is present, no fallback - even when the text
 *      also mentions a limit. A real defect outranks a quota.
 *   4. If there is no failure text at all, no fallback. We do not guess.
 *
 * Anything this function cannot classify comes back as `stop` with a reason that
 * names what was missing, so the workflow reports it instead of guessing.
 */

/**
 * Vercel's deployment-limit failure. The dashboard and the API word it as
 * "Deployment rate limited — retry in 24 hours"; the em dash and the hours vary,
 * so the pattern does not depend on either.
 */
const RATE_LIMIT_PATTERNS = [
  /deployment rate limit(?:ed|s)?/i,
  /rate limited[^.]{0,80}retry in \d+\s*(?:hours?|h)/i,
  /too many deployments/i,
  /exceeded[^.]{0,60}(?:daily|deployment)[^.]{0,40}(?:limit|quota)/i,
];

/**
 * Signals that the failure was the build itself. Their presence blocks a fallback
 * even if a limit phrase appears somewhere in the same text, because a build
 * error is the one case where deploying elsewhere would be actively harmful.
 */
const BUILD_FAILURE_PATTERNS = [
  /command ["'][^"']+["'] exited with \d+/i,
  /\b(?:error|failed) during build\b/i,
  /build failed/i,
  /failed to compile/i,
  /typescript|type error|tsc\b/i,
  /module not found|cannot find module/i,
  /npm err!|pnpm err!|elifecycle/i,
  /exit code [1-9]/i,
];

/** Every field of a Vercel deployment object that can carry the failure text. */
export function readFailureMessages(deployment) {
  const fields = [deployment?.errorMessage, deployment?.readyStateReason, deployment?.errorCode, deployment?.errorStep];
  return fields.filter((value) => typeof value === 'string' && value.trim().length > 0);
}

function firstMatch(patterns, text) {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  return null;
}

/**
 * @param {{ status?: string, messages?: string[] }} input
 *   status: the deployment state as Vercel reports it (READY, ERROR, CANCELED, BUILDING, QUEUED).
 *   messages: the failure text fields, in the order readFailureMessages returns them.
 * @returns {{ action: 'deploy-cloudflare' | 'stop', notify: boolean, reason: string, matchedOn?: string, blockedBy?: string }}
 *   notify: whether a human should hear about this. A success is silence; a stop that
 *   hid a real failure is not.
 */
export function decideFallback({ status, messages } = {}) {
  const state = String(status ?? '').toUpperCase();
  const text = (Array.isArray(messages) ? messages : []).join('\n').trim();

  if (!state) {
    return { action: 'stop', notify: true, reason: 'No deployment status was supplied, so the failure cannot be classified.' };
  }

  if (state === 'READY') {
    return { action: 'stop', notify: false, reason: 'The Vercel deployment succeeded; Cloudflare is not used.' };
  }

  if (state !== 'ERROR') {
    // QUEUED, BUILDING, INITIALIZING, CANCELED. A cancellation is not a quota failure,
    // and a deployment still running has not failed yet.
    return { action: 'stop', notify: false, reason: `Deployment state ${state} is not a failure; nothing to fall back from.` };
  }

  if (!text) {
    return { action: 'stop', notify: true, reason: 'The deployment failed with no failure text, so it cannot be proven to be the deployment limit.' };
  }

  const buildSignal = firstMatch(BUILD_FAILURE_PATTERNS, text);
  const limitSignal = firstMatch(RATE_LIMIT_PATTERNS, text);

  if (buildSignal) {
    return {
      action: 'stop',
      notify: true,
      reason: 'The build itself failed; deploying to Cloudflare would hide a real defect.',
      blockedBy: buildSignal,
    };
  }

  if (limitSignal) {
    return {
      action: 'deploy-cloudflare',
      notify: false,
      reason: 'Vercel refused the deployment because of its deployment limit.',
      matchedOn: limitSignal,
    };
  }

  return { action: 'stop', notify: true, reason: 'The failure text is not the deployment limit, so it is reported rather than worked around.' };
}
