# Code review checklist

Working agreements for reviewing this repository's pull requests. The goal is code and design quality, early risk detection, knowledge transfer and keeping the project's standards - not proving the reviewer is cleverer than the author.

## Principles

- Critique the code, not the person ("this code ...", not "you did ...").
- Assume good intent: the author usually thought about a solution.
- Be specific: name the scenario ("a race happens if two requests overlap here"), not "this is bad".
- Suggest a fix, or ask ("what do you think about ...?").
- Separate blocking from non-blocking with the labels below.
- Review the design first, then the lines.

## Labels

| Label | Meaning |
| --- | --- |
| `blocking:` | Must be fixed before merge |
| `suggestion:` | Improvement worth considering |
| `question:` | Needs clarification |
| `nit:` | Small polish, never blocking |
| `praise:` | Something genuinely good - say it |

## What to review

### Design and structure
- Is the solution simple and clear (KISS)?
- Is there duplication that should be removed (DRY, carefully)?
- Does it respect the architecture: tenant isolation, shared `@aqar/*` packages, app boundaries (an app never imports another app's source)?
- Is the abstraction at the right level?

### Correctness
- Edge cases, error handling, null/undefined safety, concurrency and race conditions.

### Security (highest priority here)
- Is the verified Firebase token the only source of identity?
- Can the client force a workspace id?
- Input validation on the server, authorization at the API - not only in the UI?
- No secrets or tokens in URLs, logs, or committed files.

### Performance
- N+1 queries, unnecessary re-renders, bundle size / lazy loading, caching.

### Maintainability
- Clear names, short single-purpose functions, comments that say why, and tests - especially negative tests for identity and tenant boundaries.

### Project standards
- Style and linting, naming conventions, package boundaries, Arabic/English parity where required.

## PR size and timing

- Prefer small, focused PRs (roughly <400 changed lines when possible). Large PRs are reviewed in stages or split.
- Review quickly (within a working day where possible) so the flow does not stall.
- For drafts, review direction and design, not fine details.
- Never approve a PR whose CI is red; ask for exact-head CI after any significant rewrite.

## Stacked / dependent PRs

- Review bottom-up: the foundation first, then each layer above it.
- Do not approve an upper layer before the layer it stacks on is settled.

## Current stack assessment

Sizes from `gh pr view` at the time of writing:

| PR | Draft | Merge state | Size | Review note |
| --- | --- | --- | --- | --- |
| #210 foundation | no | **DIRTY** | 200 files, +11658/-6378 | `blocking:` has merge conflicts with `main`; resolve before review. Review this first - everything stacks on it. |
| #228 ideas | yes | CLEAN | 19 files, +966/-205 | Reviewable size. Low risk. |
| #230 market research | yes | UNSTABLE | 72 files, +7152/-189 | Large; review in stages (directory/detail first, then the subviews). Check the app's local CRM layer for tenant-boundary regressions. |
| #239 commercial hub | yes | CLEAN | 29 files, +6799/-2 | Large but mostly moved code; focus on the `/websites/pricing` admin actions and the providers wiring. |
| #242 crm-sales | yes | UNSTABLE | 59 files, +14109/-22 | Very large; review bottom-up per slice commit (`git log` is slice-ordered). Security checklist matters most here (company/contact/opportunity writes). |
| #250 growth operations | yes | CLEAN | 82 files, +16044/-3 | Very large; the CRM layer is duplicated per app by design - review the boundary rule and skip re-reviewing identical copies against each other. |

Open items for authors before requesting final review: resolve #210's conflicts, re-run exact-head CI on every branch after any rebase, and keep the PR descriptions current with the slice list.

## Automation inventory

Already wired in the repository:

- **CodeQL** (`.github/workflows/codeql.yml`) and **CodeRabbit** on pull requests.
- **Dependabot** (`.github/dependabot.yml`) for dependency updates.
- **PR labels** (`.github/workflows/pr-labeler.yml`): size from the diff (generated files excluded), type from the conventional-commit prefix, and path labels.
- **Repository gates in CI**: `tsc`, `check:boundaries`, `check:dead-code` (a custom script: every app feature file must be imported inside its own app; dynamic `import()` counts, intentional exceptions are listed with reasons), `check:style`, `check:docs`, contracts regeneration drift, `check:skills-index`, plus the browser accessibility audit and the e2e journey workflow.
- **pnpm audit** through `audit:deps`.

Added with this checklist:

- **Semgrep** (`semgrep/tenant-isolation.yml` + `.github/workflows/semgrep.yml`): custom rules that flag workspace identity taken from the request body or query, workspace paths built from request values, and committed credential-looking literals.
- **Stack retargeting** (`.github/workflows/retarget-stack.yml`): when a stacked parent merges, every open PR based on it is moved onto the parent's base automatically and gets a comment asking for exact-head CI. Descriptions stay human-owned - update the PR body when a slice changes.
- **Dependency review** (`.github/workflows/dependency-review.yml`): fails a PR that introduces a dependency with a high-severity advisory.
- **Dependency audit** (`.github/workflows/dependency-audit.yml`): weekly scheduled `audit:deps` sweep for advisories published after a package was added.

Still missing, and why it is not automated here:

- **Branch protection / merge queue** - repository settings, not code: an admin must add a ruleset on `main` with the required checks and a required review. Until then auto-merge is deliberately not enabled, because it would merge without the review the policy requires.
- **Next-runtime e2e and visual regression coverage** - the harness exists: the `next-runtime` job in `.github/workflows/e2e.yml` runs seeded Next journeys and the visual comparisons for the apps listed in `e2e/next/lib/config.mjs` (currently market-research and venture-studio, each in its own seeded workspace). The gap is coverage, not tooling: the remaining apps are added to that config app by app, and an app is only covered once its journeys and baseline screenshots are in it.

Deliberately deferred, with reasons:

- **ESLint/typescript-eslint for TS** - blocked by the TS 7 toolchain until typescript-eslint supports it; the existing style and boundary scripts cover the architecture rules meanwhile.
- **Danger / reviewdog** - the PR labeler already covers the routine comments, and CI annotations surface linter output.
- **Graphite** - stacked-PR tooling is an external service decision; the stack order is tracked in the PR descriptions.
- **Knip** - attempted on this branch: knip 5.88 crashes against the TS 7 toolchain (`TypeError` in its TypeScript module resolution, the same TS 7 blocker as typescript-eslint). Revisit when Knip declares TS 7 support; the conservative config (files and dependencies only, exports off because each app intentionally carries its own CRM layer) is recorded in this checklist's history.
- **SonarQube / SonarCloud** - cost and setup outweigh the current team size; CodeQL plus Semgrep cover the security checks.

