---
name: git-workflow
description: Check repository state and guide safe branches, staging, commits, and pushes for Aqar CRM.
metadata:
  source: Adapted from anexpn/claude-plugins at commit dfa5096b6be760c91d0db1ff5209e6e9f6f06c16
---

# Git Workflow

This project skill adapts the last available upstream version. The upstream repository is archived and removed this skill from its current branch.

## Before work
- Confirm repository root, origin URL, branch, HEAD, and git status.
- Inspect uncommitted/untracked files. Preserve the user's work; never reset, clean, discard, or stash it automatically.
- If work overlaps, inspect and continue safely when possible. Ask only when a decision is needed to avoid overwriting user work.
- Do not initialize Git in an exported ZIP or detached folder unless the user asks.

## Branches
- Use a task branch for ordinary feature work: Feat/<short-slug>. Use fix/, docs/, or chore/ when appropriate.
- Git ref syntax disallows a colon in branch names; use Feat/ instead of the literal Feat:.
- Check status before switching branches. Never hide or overwrite user changes.
- Work directly on main only when the user explicitly requests it or repository policy requires it.

## Commits and pushes
- Commit only when requested or explicitly authorized for the task.
- Stage explicit paths, inspect the staged diff/status, and check for secrets and generated files.
- Keep commits focused and use the repository's Conventional Commit style: feat(scope):, fix(scope):, docs(scope):, chore(scope):.
- Do not add journals, unrelated files, or temporary artifacts. Never bypass hooks with --no-verify.
- Verify origin and the latest remote head before pushing. Use fast-forward updates; never force-push without explicit authorization.
- If the user asks for a direct main commit, follow that instruction after verifying the current head and exact changes.

## After commit
Report the commit, branch, and checks actually run. Never claim validation that did not run.

## Migration branches and multi-phase work

The migration (#200) runs as a sequence of phases on one repository, so branch and commit discipline is what keeps a phase reviewable.

- **One phase, one branch, one PR.** Inventory (#201), pnpm (#202), Next foundation (#203) and each app extraction are separate branches. A branch that mixes a package-manager change with a route move cannot be reviewed for feature parity, and cannot be reverted alone.
- **Name the issue in the branch.** Use `Feat/<issue>-<slug>` for repository conventions or `instinct/<issue>-<slug>` when the work comes from an automated lane, and put the issue number in the commit subject scope.
- **Never push directly to `main` and never force-push a branch under review.** A correction goes on as a new commit; a rewritten history loses the review comments that justified it.
- **Generated files travel with their source.** A regenerated skills index, API contract or SEO asset belongs in the same commit as the change that made it stale. Regenerating on `main` afterwards is a second, unexplained diff.
- **Do not stage a lockfile you did not mean to change.** A lockfile diff from a local install of an unrelated tool is the most common accidental dependency change in this repository.
- **Never bypass hooks.** `--no-verify` turns a caught problem into a shipped one.
- **Check the base before you branch and before you push.** `main` moves several times a day here; rebase or merge deliberately, and say which base a PR was built against when reporting it.
