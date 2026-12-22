#!/usr/bin/env node
/**
 * The workflow's entry point. Waits for the Vercel deployment of this commit to
 * reach a terminal state, asks fallback-decision.mjs what to do, and reports it
 * as step outputs (`action`, `reason`).
 *
 * It never decides on its own and it never deploys anything: the workflow reads
 * the outputs and does the deploying.
 *
 * Environment:
 *   VERCEL_TOKEN          required, a token that can read deployments
 *   VERCEL_PROJECT_ID     required by the workflow; narrows the lookup to this project
 *   VERCEL_TEAM_ID        optional, for a team-owned project
 *   GITHUB_SHA            the commit to judge
 *   GITHUB_REPOSITORY     owner/name for the Vercel commit-status fallback
 *   GITHUB_TOKEN          read-only token for GitHub commit statuses
 *   FALLBACK_MAX_WAIT     seconds to wait for a terminal state (default 900)
 *   FALLBACK_POLL_SECONDS seconds between reads (default 20)
 *   GITHUB_OUTPUT         where the outputs are written, when running in Actions
 */
import { appendFileSync } from 'node:fs';
import { decideFallback } from './fallback-decision.mjs';
import { latestVercelCommitStatus, vercelStatusAsDeployment } from './github-vercel-status.mjs';
import { listDeploymentsForCommit, newestDeployment } from './vercel-deployment.mjs';

const TERMINAL = new Set(['READY', 'ERROR', 'CANCELED']);

function writeOutput(name, value) {
  const line = `${name}=${String(value).replace(/\n/g, ' ')}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line);
  else process.stdout.write(line);
}

async function main() {
  const token = process.env.VERCEL_TOKEN ?? '';
  const sha = process.env.GITHUB_SHA ?? '';
  const maxWaitSeconds = Number(process.env.FALLBACK_MAX_WAIT ?? 900);
  const pollSeconds = Number(process.env.FALLBACK_POLL_SECONDS ?? 20);
  const deadline = Date.now() + maxWaitSeconds * 1000;

  let deployment = null;
  while (Date.now() < deadline) {
    const deployments = await listDeploymentsForCommit({
      token,
      sha,
      projectId: process.env.VERCEL_PROJECT_ID,
      apiBase: process.env.VERCEL_API_BASE || undefined,
      teamId: process.env.VERCEL_TEAM_ID,
    });
    const apiDeployment = newestDeployment(deployments);
    const commitStatus = await latestVercelCommitStatus({
      token: process.env.GITHUB_TOKEN ?? '',
      repository: process.env.GITHUB_REPOSITORY ?? '',
      sha,
    });
    const statusDeployment = vercelStatusAsDeployment(commitStatus);

    // Both sources describe the same commit. Prefer the newest provider event so a
    // later successful Vercel status can supersede an older failed deployment record.
    deployment =
      statusDeployment && (!apiDeployment || statusDeployment.createdAt >= apiDeployment.createdAt)
        ? statusDeployment
        : apiDeployment;
    if (deployment && TERMINAL.has(deployment.status.toUpperCase())) break;
    await new Promise((resolve) => setTimeout(resolve, pollSeconds * 1000));
  }

  if (!deployment) {
    // No deployment at all is not a quota failure. It is usually a missing project
    // link or a token that cannot see the project, and it has to be looked at.
    writeOutput('action', 'stop');
    writeOutput('notify', 'true');
    writeOutput('reason', `No Vercel deployment was found for ${sha || '(no SHA)'} within ${maxWaitSeconds}s.`);
    return;
  }

  if (!TERMINAL.has(deployment.status.toUpperCase())) {
    writeOutput('action', 'stop');
    writeOutput('notify', 'true');
    writeOutput('reason', `The deployment for ${sha} was still ${deployment.status} after ${maxWaitSeconds}s; nothing was decided.`);
    return;
  }

  const decision = decideFallback({ status: deployment.status, messages: deployment.messages });
  writeOutput('action', decision.action);
  writeOutput('notify', String(decision.notify));
  writeOutput('reason', decision.reason);
  if (decision.matchedOn) writeOutput('matched_on', decision.matchedOn);
  if (decision.blockedBy) writeOutput('blocked_by', decision.blockedBy);
  writeOutput('deployment_url', deployment.url);
}

main().catch((error) => {
  // A failure to read Vercel is reported as a failure, never as a fallback.
  console.error(error instanceof Error ? error.message : String(error));
  writeOutput('action', 'stop');
  writeOutput('notify', 'true');
  writeOutput('reason', `Could not read the Vercel deployment: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
