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
