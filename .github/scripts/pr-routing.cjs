// Runs from the default branch only. PR filenames and labels are data.
const config = require('./roles.json');
const serviceAccounts = new Set(['instinct-bot', 'github-actions[bot]', 'dependabot[bot]', 'vercel[bot]']);

function matchesRole(role, files) {
  // Routine documentation updates accompanying code do not need a separate documentation review.
  if (role.name === 'documentation' && files.some(file => !file.endsWith('.md'))) return false;
  return role.paths.some(pattern => files.some(file => new RegExp(pattern, 'i').test(file)));
}

function planRouting({ number, files, labels = [], author, eligible, assignees = [], requested = [], reviewed = [], draft = false }) {
  const key = value => value.toLowerCase();
  const allowed = new Set(eligible.map(key).filter(login => !serviceAccounts.has(login) && !login.endsWith('[bot]')));
  const authorKey = key(author);
  const existing = new Set([...requested, ...reviewed].map(key));
  const explicit = new Set(labels.filter(x => x.startsWith('review:')).map(x => x.slice(7)));
  const selected = [];
  const matched = [];
  const uncovered = [];
  for (const [index, role] of config.roles.entries()) {
    if (!explicit.has(role.name) && !matchesRole(role, files)) continue;
    matched.push(role.name);
    const candidates = role.reviewers.filter(login => allowed.has(key(login)) && key(login) !== authorKey);
    if (!candidates.length) {
      uncovered.push(role.name);
      continue;
    }
    // Rotate among the configured owners. Reuse a selected reviewer for overlapping roles.
    const reused = candidates.find(login => selected.some(x => key(x) === key(login)));
    const login = reused || candidates[(number + index) % candidates.length];
    if (!selected.some(x => key(x) === key(login))) {
      if (selected.length >= 15) {
        uncovered.push(role.name);
        continue;
      }
      selected.push(login);
    }
  }
  if (!selected.length && !draft) {
    const fallback = config.fallback.filter(login => allowed.has(key(login)) && key(login) !== authorKey);
    if (fallback.length) selected.push(fallback[number % fallback.length]);
  }
  const assignee = assignees.length ? null : allowed.has(authorKey) && !authorKey.endsWith('[bot]')
    ? author : selected[0] || config.fallback.find(login => allowed.has(key(login))) || null;
  return {
    assignee, roles: matched, uncovered,
    reviewers: draft ? [] : selected.filter(login => !existing.has(key(login))),
  };
}

async function routePullRequest({ github, context, core }) {
  const run = context.payload.workflow_run;
  if (!run || run.event !== 'pull_request' || run.conclusion !== 'success') return;
  const repo = context.repo;
  let numbers = (run.pull_requests || []).map(pr => pr.number);
  if (!numbers.length) {
    const associated = await github.paginate(github.rest.repos.listPullRequestsAssociatedWithCommit, {
      ...repo, commit_sha: run.head_sha, per_page: 100,
    });
    numbers = associated.map(pr => pr.number);
  }
  for (const number of new Set(numbers)) {
    const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: number });
    if (pr.state !== 'open' || pr.head.sha !== run.head_sha ||
        pr.base.repo.id !== context.payload.repository.id) continue;
    if (pr.changed_files > 3000) {
      core.warning('PR #' + number + ' exceeds the GitHub file-list limit. Route manually.');
      continue;
    }
    const changed = await github.paginate(github.rest.pulls.listFiles, {
      ...repo, pull_number: number, per_page: 100,
    });
    const files = changed.flatMap(file => [file.filename, ...(file.previous_filename ? [file.previous_filename] : [])]);
    const labels = pr.labels.map(label => label.name);
    const relevant = config.roles.filter(role => labels.includes('review:' + role.name) || matchesRole(role, files));
    const possible = new Set([pr.user.login, ...config.fallback, ...relevant.flatMap(role => role.reviewers)]);
    const eligible = [];
    for (const login of possible) {
      if (serviceAccounts.has(login.toLowerCase()) || login.endsWith('[bot]')) continue;
      try {
        const { data } = await github.rest.repos.getCollaboratorPermissionLevel({ ...repo, username: login });
        if (['admin', 'write', 'maintain'].includes(data.permission) ||
            ['admin', 'write', 'maintain'].includes(data.role_name)) eligible.push(login);
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    const reviews = await github.paginate(github.rest.pulls.listReviews, { ...repo, pull_number: number, per_page: 100 });
    const plan = planRouting({
      number, files, labels, author: pr.user.login, eligible, draft: pr.draft,
      assignees: pr.assignees.map(x => x.login),
      requested: pr.requested_reviewers.map(x => x.login),
      reviewed: reviews.filter(x => ['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'].includes(x.state) && x.user).map(x => x.user.login),
    });
    core.info('PR #' + number + ' roles: ' + plan.roles.join(', '));
    if (plan.uncovered.length) core.warning('No independent reviewer for: ' + plan.uncovered.join(', '));
    if (plan.assignee) {
      try {
        await github.request('GET /repos/{owner}/{repo}/assignees/{assignee}', { ...repo, assignee: plan.assignee });
        await github.rest.issues.addAssignees({ ...repo, issue_number: number, assignees: [plan.assignee] });
        core.info('Assigned ' + plan.assignee);
      } catch (error) {
        if (error.status !== 404) throw error;
        core.warning('Assignee unavailable: ' + plan.assignee);
      }
    }
    if (plan.reviewers.length) {
      await github.rest.pulls.requestReviewers({ ...repo, pull_number: number, reviewers: plan.reviewers });
      core.info('Requested ' + plan.reviewers.join(', '));
    }
  }
}

module.exports = { planRouting, routePullRequest };
