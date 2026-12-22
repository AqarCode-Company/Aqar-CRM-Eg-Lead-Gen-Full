---
name: git-workflow
description: Check repository state and guide safe branches, staging, commits and pushes for Aqar CRM, including the branch and commit discipline a phased migration needs.
metadata:
  source: Adapted from anexpn/claude-plugins at commit dfa5096b6be760c91d0db1ff5209e6e9f6f06c16
---

# Git Workflow

## Purpose and scope

Owns the local git contract: what to inspect before touching a branch, what may be staged, how a commit is written, when a push is allowed, and what the report afterwards contains. This project skill adapts the last available upstream version; the upstream repository is archived and removed this skill from its current branch, so the rules below are the project's own.

It does not own the pull request (`issue-delivery`), the handoff to a committer (`agent-coordination`), or what the code should be (`code-review`).

## When to activate

- Before any change to a branch, an index, a commit or a remote.
- When a task arrives with uncommitted work in the tree.
- When work is stacked, rebased, or built on a branch that has moved.
- Before reporting a commit, a branch or a push as done.

## Required investigation

1. `git rev-parse --show-toplevel` and `git status --short`: the repository root, and every uncommitted or untracked file.
2. `git remote -v` and `git rev-parse --abbrev-ref HEAD`: which remote, which branch.
3. `git log --oneline -5` on the branch and on the base, so the base is a commit rather than an assumption.
4. `git diff --stat` and `git diff --cached --stat` before staging or committing: what is actually about to travel.
5. For a stacked change, the remote head of the branch it stacks on (`git ls-remote`), because `main` moves several times a day here.
6. For a branch claimed to have landed, inspect the PR's `merge_commit_sha` and the target tree. A squash-merged branch head is not an ancestor of `main`; `git branch --contains <branch-head>` can correctly report no ancestry even though the PR's content is on `main`.

## Engineering principles

- **The user's work is not yours to discard.** Never reset, clean, discard or stash it automatically.
- **Stage explicit paths.** A commit is a decision about what travels, and `git add -A` makes that decision for you.
- **History under review is append-only.** A correction is a new commit; a force-push loses the comments that justified the change.
- **Hooks are part of the gate.** A bypassed hook is a caught problem shipped.
- **Verify the base before branching and before pushing**, and say which base a branch was built against when reporting it.
- **Squash merge changes the ancestry test.** The original branch head is not an ancestor of the squash merge commit. To verify landing, read the PR's `merge_commit_sha`, then inspect that commit or the current target tree; do not use `git branch --contains` or branch-head ancestry as proof of absence.
- **Report only what ran.** A commit message and a report claim evidence; neither may invent it.

## Implementation guidelines

### Before work

- Confirm repository root, origin URL, branch, HEAD, and git status.
- Inspect uncommitted/untracked files. Preserve the user's work; never reset, clean, discard, or stash it automatically.
- If work overlaps, inspect and continue safely when possible. Ask only when a decision is needed to avoid overwriting user work.
- Do not initialize Git in an exported ZIP or detached folder unless the user asks.

### Branches

- Use a task branch for ordinary feature work: Feat/<short-slug>. Use fix/, docs/, or chore/ when appropriate.
- Git ref syntax disallows a colon in branch names; use Feat/ instead of the literal Feat:.
- Check status before switching branches. Never hide or overwrite user changes.
- Work directly on main only when the user explicitly requests it or repository policy requires it.

### Commits and pushes

- Commit only when requested or explicitly authorized for the task.
- Stage explicit paths, inspect the staged diff/status, and check for secrets and generated files.
- Keep commits focused and use the repository's Conventional Commit style: feat(scope):, fix(scope):, docs(scope):, chore(scope):.
- Do not add journals, unrelated files, or temporary artifacts. Never bypass hooks with --no-verify.
- Verify origin and the latest remote head before pushing. Use fast-forward updates; never force-push without explicit authorization.
- If the user asks for a direct main commit, follow that instruction after verifying the current head and exact changes.

### After commit

Report the commit, branch, and checks actually run. Never claim validation that did not run.

### Migration branches and multi-phase work

The migration (#200) runs as a sequence of phases on one repository, so branch and commit discipline is what keeps a phase reviewable.

- **One phase, one branch, one PR.** Inventory (#201), pnpm (#202), Next foundation (#203) and each app extraction are separate branches. A branch that mixes a package-manager change with a route move cannot be reviewed for feature parity, and cannot be reverted alone.
- **Name the issue in the branch.** Use `Feat/<issue>-<slug>` for repository conventions or `instinct/<issue>-<slug>` when the work comes from an automated lane, and put the issue number in the commit subject scope.
- **Never push directly to `main` and never force-push a branch under review.** A correction goes on as a new commit; a rewritten history loses the review comments that justified it.
- **Generated files travel with their source.** A regenerated skills index, API contract or SEO asset belongs in the same commit as the change that made it stale. Regenerating on `main` afterwards is a second, unexplained diff.
- **Do not stage a lockfile you did not mean to change.** A lockfile diff from a local install of an unrelated tool is the most common accidental dependency change in this repository.
- **Never bypass hooks.** `--no-verify` turns a caught problem into a shipped one.
- **Check the base before you branch and before you push.** `main` moves several times a day here; rebase or merge deliberately, and say which base a PR was built against when reporting it.

## Anti-patterns

- `git add -A` or `git add .` in a tree with unrelated changes.
- A commit that mixes a package-manager change with a route move, or a phase with its neighbour.
- A lockfile diff nobody meant to make, from a local install of an unrelated tool.
- `--no-verify` to get past a hook that was doing its job.
- A force-push to a branch under review.
- Regenerating a generated file on `main` afterwards instead of in the commit that made it stale.
- A commit message that claims a check ran when it did not.
- Calling work unmerged solely because `git branch --contains <branch-head>` does not list `main` after a squash merge.
- Committing on `main` because the branch felt like overhead.

## Security considerations

- Read the staged diff for secrets before every commit: an `.env`, a token, a connection string, a customer export, a screenshot with a phone number in it. `git diff --cached` is the last place this is cheap to catch.
- A remote URL that embeds a credential is a credential in `.git/config`. Use the credential helper or the environment, never a URL.
- Force-pushing a shared branch destroys other people's commits and the review record. It needs explicit authorization, and it is never the fix for a conflict you did not read.
- Pushing to `main` bypasses review by construction. It needs the user's explicit request, and the current head is verified first.
- A generated artifact committed by hand can carry data the generator would not have written. Generate it, do not paste it.

## Testing and validation

- Inspect `git diff --cached` before the commit, and `git show --stat HEAD` after it.
- Run the checks the change claims, and put their names in the report with the result.
- After a push, confirm the remote head matches the local commit (`git ls-remote`), rather than assuming the push landed.
- For a stacked branch, confirm the base commit exists on the remote before reporting the stack.

## Definition of done

- The tree was inspected first, and the user's uncommitted work is intact.
- The branch follows the naming convention and carries its issue number where the work has one.
- The commit stages explicit paths, has a Conventional Commit subject, and contains no secret and no generated file that belongs with its source.
- The base is verified, the push (if any) was authorized, and the remote head matches.
- The report names the commit, the branch and the checks that actually ran.

## Related skills

`issue-delivery` for the pull request and the merge gate, `agent-coordination` for stacked work and the handoff format, `code-review` for what the diff must contain, `devops-vercel` for what CI runs on it.
