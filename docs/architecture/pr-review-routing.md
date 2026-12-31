# Pull request review routing

The role roster and path rules live in `.github/scripts/roles.json`. Edit the roster when responsibilities change. The same collaborator can cover several roles. These assignments are a routing proposal and can be adjusted by the team.

The routing workflow selects independent reviewers for changed paths and rotates among configured collaborators. It reuses reviewers across overlapping roles, preserves existing assignees and review requests, and skips self-review. Drafts receive an assignee when possible and wait for review until ready. A `review:<role>` label can request a specific role when filenames do not reveal the impact. The available role names are listed in the roster.

Only collaborators with write, maintain or admin access are eligible. Service accounts are excluded. If no eligible independent reviewer exists for a role, the workflow logs a warning for manual follow-up. Unknown paths use a fallback maintainer. GitHub CODEOWNERS and required review rules still apply independently.

The unprivileged signal runs on pull request events. A separate workflow runs from the default branch with write access to request reviews and assign issues. It never checks out or executes pull request code. Stale signals are ignored when the head has changed. Fork approval policies and repository Actions settings can affect whether a signal runs.

Run `node --test .github/scripts/pr-routing.test.cjs` to validate routing changes. Existing pull requests are routed on their next supported event or can be assigned manually.
