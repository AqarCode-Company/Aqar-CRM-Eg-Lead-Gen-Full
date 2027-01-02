#!/usr/bin/env node
/**
 * Deploys the Vercel projects a change reaches, and no other.
 *
 * Only projects whose built inputs changed since their latest production deployment are included.
 * Vercel applies owner-level limits to the whole team, so the count includes previews and deployments
 * for other projects. This script checks the 24-hour, 1-hour, and 5-minute windows before deploying.
 *
 * Each project is compared with the commit it last deployed, not with the previous commit. Several
 * merges close together therefore become one deployment, and a deployment that failed or was refused
 * is picked up by the next run instead of being lost.
 *
 *   node scripts/deploy-changed.mjs --dry-run         # say what would be deployed
 *   node scripts/deploy-changed.mjs                   # deploy what changed
 *
 * Needs VERCEL_TOKEN. While `git.deploymentEnabled.main` is true in a project's vercel.json, Vercel
 * deploys that project by itself and this script leaves it alone, so the two never deploy it twice.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const API = 'https://api.vercel.com';
const DAY_MS = 86_400_000;
export const DAILY_LIMIT = 100;
export const HOURLY_LIMIT = 100;
export const FIVE_MINUTE_LIMIT = 60;
const HOUR_MS = 3_600_000;
const FIVE_MINUTES_MS = 300_000;

/** The team and project ids are identifiers, not credentials. */
const TEAM_ID = 'team_9QoV730Vt3ascAHG81C1Z7OJ';
export const PROJECTS = {
  api: 'prj_hUIjUMNtCJonbEADtP00wE1U4cB8',
  'crm-sales': 'prj_hxR0uP4uGNrLvHuFVK0r4jzWkk7A',
  'commercial-hub': 'prj_E76c6PTDMAAN56WMCwgSwQqmQDGe',
  'delivery-success': 'prj_xgwgFmSAmI6R0sSZpVmCPVcIwLok',
  'growth-operations': 'prj_bWrvZPG1hn9k9bWvLpta4pez1Oio',
  'market-research': 'prj_ylmxyMtfUsIuLe8D0scE06uB0HGL',
  'solution-studio': 'prj_FmbhZYZI3qIJjWAWLa6xRSBVayuS',
  'venture-studio': 'prj_x8fu3xJm4Zesr1BgXcrDpEwkTKX2',
};

/** What every project installs from. */
const SHARED_FILES = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc'];

/** What the functions in api/ are built from besides api/ itself. The test holds it to the imports. */
export const API_PATHS = ['api/', 'packages/contracts/', 'public/', 'vercel.json', 'tsconfig.json'];

/** Files that sit in a source folder and never reach a build. */
const NOT_BUILT = /(\.test\.tsx?|\.md|\/\.env\.example|\/vitest\.(config|setup)\.ts)$/;

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** The package folders an application is built from: its own, and its workspace dependencies' own. */
export function workspaceFolders(root, app) {
  const folderByName = new Map(
    readdirSync(path.join(root, 'packages'))
      .filter((dir) => existsSync(path.join(root, 'packages', dir, 'package.json')))
      .map((dir) => [readJson(path.join(root, 'packages', dir, 'package.json')).name, `packages/${dir}`]),
  );
  const folders = new Set();
  const visit = (folder) => {
    if (folders.has(folder)) return;
    folders.add(folder);
    const { dependencies = {}, devDependencies = {} } = readJson(path.join(root, folder, 'package.json'));
    for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
      if (folderByName.has(name)) visit(folderByName.get(name));
    }
  };
  visit(`apps/${app}`);
  return [...folders].map((folder) => `${folder}/`);
}

/** The first changed file that reaches the project, or null when none does. */
export function reachedBy(root, project, files) {
  const paths = project === 'api' ? API_PATHS : workspaceFolders(root, project);
  const reaches = (file) =>
    SHARED_FILES.includes(file) ||
    (!NOT_BUILT.test(file) && paths.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry)));
  return files.find(reaches) ?? null;
}

/** Whether Vercel's Git integration still deploys this project on a push to main. */
export function deploysItself(root, project) {
  const file = project === 'api' ? 'vercel.json' : path.join('apps', project, 'vercel.json');
  return readJson(path.join(root, file)).git?.deploymentEnabled?.main !== false;
}

/** The files changed since `base`, or null when Git does not know that commit. */
function changedSince(root, base, head) {
  try {
    return execFileSync('git', ['diff', '--name-only', base, head], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
      .split('\n')
      .filter(Boolean);
  } catch {
    return null;
  }
}

async function vercel(token, route, params, body) {
  const url = `${API}${route}?${new URLSearchParams({ teamId: TEAM_ID, ...params })}`;
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(`Vercel answered ${response.status} on ${route}: ${answer.error?.message ?? 'no message'}`);
    error.status = response.status;
    throw error;
  }
  return answer;
}

/** The commit a project last deployed or is deploying now. A failed or cancelled one does not count. */
async function lastDeployedCommit(token, project) {
  const { deployments } = await vercel(token, '/v7/deployments', {
    projectId: PROJECTS[project],
    target: 'production',
    state: 'READY,BUILDING,INITIALIZING,QUEUED',
    limit: '1',
  });
  return deployments[0]?.meta?.githubCommitSha ?? null;
}

/** The team-wide deployment count in each Vercel owner-level rate-limit window. */
async function deploymentsSince(token, since, limit) {
  const { deployments } = await vercel(token, '/v7/deployments', {
    since: String(since),
    limit: String(limit),
  });
  return deployments;
}

export async function deploymentUsage(token, now = Date.now()) {
  const [day, hour, fiveMinutes] = await Promise.all([
    deploymentsSince(token, now - DAY_MS, DAILY_LIMIT),
    deploymentsSince(token, now - HOUR_MS, HOURLY_LIMIT),
    deploymentsSince(token, now - FIVE_MINUTES_MS, FIVE_MINUTE_LIMIT),
  ]);
  return { day: day.length, hour: hour.length, fiveMinutes: fiveMinutes.length };
}

/** The slots available before any Vercel owner-level deployment limit is reached. */
export function deploymentCapacity(usage) {
  return Math.max(
    0,
    Math.min(
      DAILY_LIMIT - usage.day,
      HOURLY_LIMIT - usage.hour,
      FIVE_MINUTE_LIMIT - usage.fiveMinutes,
    ),
  );
}

function report(line) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
}

async function main() {
  const root = DEFAULT_ROOT;
  const argumentsAfterNode = process.argv.slice(2);
  const unsupported = argumentsAfterNode.filter((argument) => argument !== '--dry-run');
  if (unsupported.length > 0) {
    throw new Error(`Only --dry-run is supported; found ${unsupported.join(', ')}.`);
  }
  const dryRun = argumentsAfterNode.includes('--dry-run');
  // A dry run answers for every project, and real runs only consider projects without Git auto-deployments.
  const wanted = Object.keys(PROJECTS).filter((project) => dryRun || !deploysItself(root, project));
  if (wanted.length === 0) {
    report('Vercel deploys every project by itself (`git.deploymentEnabled.main` is true). Nothing to do.');
    return;
  }
  const token = process.env.VERCEL_TOKEN;
  if (!token) throw new Error('VERCEL_TOKEN is not set. Nothing was deployed.');

  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const plan = [];
  for (const project of wanted) {
    const base = await lastDeployedCommit(token, project);
    const files = base && changedSince(root, base, head);
    const file = files ? reachedBy(root, project, files) : null;
    if (!files) plan.push([project, 'its last deployed commit is not known']);
    else if (file) plan.push([project, `${file} changed since ${base.slice(0, 8)}`]);
    else report(`- ${project}: skipped, nothing it is built from changed since ${base.slice(0, 8)}`);
  }

  const usage = await deploymentUsage(token);
  let remaining = deploymentCapacity(usage);
  report(
    `Deployments in Vercel team windows: ${usage.day}/${DAILY_LIMIT} in 24h, ${usage.hour}/${HOURLY_LIMIT} in 1h, ${usage.fiveMinutes}/${FIVE_MINUTE_LIMIT} in 5m. Planned: ${plan.length}. Available now: ${remaining}.`,
  );

  let failures = 0;
  for (const [project, reason] of plan) {
    if (remaining <= 0) {
      report(`- ${project}: deferred until a later run because the Vercel team limit is full.`);
      continue;
    }
    remaining -= 1;
    if (dryRun) {
      report(`- ${project}: would deploy, ${reason}`);
      continue;
    }
    try {
      const { url } = await vercel(token, '/v13/deployments', {}, {
        name: project,
        project: PROJECTS[project],
        target: 'production',
        gitSource: { type: 'github', repoId: process.env.GITHUB_REPOSITORY_ID, ref: 'main', sha: head },
      });
      report(`- ${project}: deploying https://${url}, ${reason}`);
    } catch (error) {
      if (error.status === 429) {
        report(`- ${project}: Vercel rate limit reached. Remaining changed apps will be retried by the next scheduled run.`);
        break;
      }
      failures += 1;
      report(`- ${project}: not deployed. ${error.message}`);
    }
  }
  if (failures > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
