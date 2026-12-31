# Pull request review routing

The role roster and path rules live in `.github/scripts/roles.json`. It covers the seven applications and shared work across front end, back end, data and migrations, operations, releases, testing, security, accessibility, design, UI/UX, localization, architecture, integrations, performance, research, product, AI, observability and documentation. The same collaborator can cover several roles. The roster can change as responsibilities change.

The routing workflow selects independent reviewers for changed paths and rotates among configured collaborators. It reuses reviewers across overlapping roles, preserves existing assignees and review requests, and skips self-review. Drafts receive an assignee when possible and wait for review until ready. A `review:<role>` label can request a specific role when filenames do not reveal the impact. The available role names are listed in the roster.

Only collaborators with write, maintain or admin access are eligible. Service accounts are excluded. The workflow requests at most 15 reviewers, respecting GitHub API limits. If no eligible independent reviewer exists for a role, or the cap prevents routing one, the workflow logs a warning for manual follow-up. Unknown paths use a fallback maintainer. GitHub CODEOWNERS and required review rules still apply independently.

The unprivileged signal runs on pull request events. A separate workflow runs from the default branch with write access to request reviews and assign issues. It never checks out or executes pull request code. Stale signals are ignored when the head has changed. Fork approval policies and repository Actions settings can affect whether a signal runs.

Run `node --test .github/scripts/pr-routing.node.cjs` to validate routing changes. Existing pull requests are routed on their next supported event or can be assigned manually.
