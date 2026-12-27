#!/usr/bin/env node
/**
 * Deploys the Vercel projects a change reaches, and no other.
 *
 * All eight projects share 100 deployments a day on the Hobby plan. Vercel's own two ways to skip a
 * project do not fit this repository: a build cancelled by the Ignored Build Step still counts, and
 * "Skip deployment" treats every file outside the workspace packages (docs/, api/, e2e/, .github/) as
 * a change to all of them. So the decision is made here, before a deployment exists.
 *
 * Each project is compared with the commit it last deployed, not with the previous commit. Several
 * merges close together therefore become one deployment, and a deployment that failed or was refused
 * is picked up by the next run instead of being lost.
 *
 *   node scripts/deploy-changed.mjs --dry-run         # say what would be deployed
 *   node scripts/deploy-changed.mjs                   # deploy what changed
 *   node scripts/deploy-changed.mjs --budget=60       # leave it to a later run past 60 a day
 *   node scripts/deploy-changed.mjs --app=crm-sales   # deploy one project, changed or not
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
    throw new Error(`Vercel answered ${response.status} on ${route}: ${answer.error?.message ?? 'no message'}`);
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

/** Every deployment all projects created in the last day, whatever became of it. */
async function deploymentsToday(token) {
  const { deployments } = await vercel(token, '/v7/deployments', {
    since: String(Date.now() - DAY_MS),
    limit: String(DAILY_LIMIT),
  });
  return deployments;
}

/** When enough of the last day's deployments are a day old for `needed` more to fit in the budget. */
export function roomAt(createdTimes, needed, budget) {
  const excess = createdTimes.length + needed - budget;
  if (excess <= 0) return new Date();
  const oldestFirst = [...createdTimes].sort((a, b) => a - b);
  return excess > oldestFirst.length ? null : new Date(oldestFirst[excess - 1] + DAY_MS);
}

/** Who created the newest deployments, so a day that runs out can be explained. */
function describe({ created, name, source, target, state, meta }) {
  const time = new Date(created).toISOString().slice(0, 16);
  return `${time} ${name} ${source ?? 'unknown'} ${target ?? 'preview'} ${state} ${meta?.githubCommitRef ?? ''}`.trim();
}

function report(line) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
}

async function main() {
  const root = DEFAULT_ROOT;
  const dryRun = process.argv.includes('--dry-run');
  const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const only = option('app');
  const budget = Number(option('budget') ?? DAILY_LIMIT);
  if (!Number.isInteger(budget)) throw new Error('--budget takes a whole number.');
  if (only && !Object.hasOwn(PROJECTS, only)) {
    throw new Error(`Unknown project "${only}". Known: ${Object.keys(PROJECTS).join(', ')}.`);
  }

  // A dry run answers for every project, so the token and the plan can be checked before the switch.
  const wanted = only
    ? [only]
    : Object.keys(PROJECTS).filter((project) => dryRun || !deploysItself(root, project));
  if (wanted.length === 0) {
    report('Vercel deploys every project by itself (`git.deploymentEnabled.main` is true). Nothing to do.');
    return;
  }
  const token = process.env.VERCEL_TOKEN;
  if (!token) throw new Error('VERCEL_TOKEN is not set. Nothing was deployed.');

  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const plan = [];
  for (const project of wanted) {
    if (only) {
      plan.push([project, 'asked for by name']);
      continue;
    }
    const base = await lastDeployedCommit(token, project);
    const files = base && changedSince(root, base, head);
    const file = files ? reachedBy(root, project, files) : null;
    if (!files) plan.push([project, 'its last deployed commit is not known']);
    else if (file) plan.push([project, `${file} changed since ${base.slice(0, 8)}`]);
    else report(`- ${project}: skipped, nothing it is built from changed since ${base.slice(0, 8)}`);
  }

  const today = await deploymentsToday(token);
  const used = today.length;
  report(`Deployments in the last 24 hours: ${used} of ${DAILY_LIMIT}. This run needs ${plan.length}.`);

  if (!only && plan.length > 0 && used + plan.length > budget) {
    const room = roomAt(today.map(({ created }) => created), plan.length, budget);
    report(room ? `There is room from ${room.toISOString().slice(0, 16)} UTC.` : 'The budget is smaller than this run.');
    report(`Newest: ${today.slice(0, 12).map(describe).join('; ')}.`);
    report(`That is past this run's budget of ${budget}. Left for the next scheduled run: ${plan.map(([project]) => project).join(', ')}.`);
    return;
  }

  let failures = 0;
  for (const [project, reason] of plan) {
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
      failures += 1;
      report(`- ${project}: not deployed. ${error.message}`);
    }
  }
  if (failures > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
