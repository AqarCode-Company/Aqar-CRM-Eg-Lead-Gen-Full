# Matt Pocock engineering skills — repository setup

This repository uses GitHub Issues and a provisional single-context domain-documentation layout. The tracker and domain conventions are recorded in:

- `docs/agents/issue-tracker.md`
- `docs/agents/domain.md`

## Install the five requested skills

Run from the repository root in a network-enabled developer/agent checkout:

```bash
npx skills@latest add mattpocock/skills --skill=wayfinder --skill=research --skill=prototype --skill=grilling --skill=domain-modeling
```

The Skills CLI copies editable skill files into the project. Follow its agent-selection prompt and choose the coding agents used by the team; do not use global installation for this repository.

The upstream repository recommends running its one-time setup skill before first use of the engineering skills. Install it separately:

```bash
npx skills@latest add mattpocock/skills --skill=setup-matt-pocock-skills
```

Then invoke `setup-matt-pocock-skills` once in the agent. Its configuration has been prepared in `docs/agents/issue-tracker.md`, `docs/agents/domain.md`, and the `Agent skills` section of root `AGENTS.md`. Review the agent's proposed edits before accepting them; do not create duplicate labels or tracker artifacts.

To update installed skills later, follow the upstream command:

```bash
npx skills@latest update
```

> The CLI installation has **not** been executed by this GitHub API session. This repository now contains the integration configuration and reproducible commands, not the installed agent-specific skill directories. The install must be run from a local/agent checkout with network access.

## Issue tracker and Wayfinder conventions

- **Provider:** GitHub Issues
- **Repository:** `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`
- **Issues:** https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues
- **Pull requests:** https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/pulls
- **PRs as a request surface:** no; implementation requests belong in Issues.
- **Wayfinder map:** one issue labelled `wayfinder:map`.
- **Wayfinder tickets:** native GitHub sub-issues where enabled, labelled `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`.
- **Dependencies:** use native GitHub issue dependencies where available.
- **Claiming:** assign an unclaimed decision ticket to the driving developer before work starts.
- **Duplicate prevention:** inspect existing labels, issues, and PRs before creating new tracker artifacts.

The `triage` skill was not requested, so this setup intentionally creates no triage-label vocabulary or new triage labels.

## How the five skills fit this repository

| Skill | Use it for | Repository-specific guardrail |
|---|---|---|
| `wayfinder` | Multi-session initiatives whose destination and decision path are not yet clear. | Map decisions as GitHub issues; do not turn the map into a duplicate implementation backlog. |
| `research` | Source-backed investigation against official docs, code, provider specifications, and first-party APIs. | Record evidence, date, confidence, and unknowns; separate verified behavior from recommendations. |
| `prototype` | Throwaway experiments that answer a specific UI, state, or domain-design question. | Keep experiments isolated from production routes, migrations, and shared components; promote only validated decisions. |
| `grilling` | Resolve product/domain decisions before committing to a design. | Research facts independently; ask the user to make business-policy decisions. |
| `domain-modeling` | Clarify bounded contexts, entities, value objects, invariants, lifecycle, and relationships. | Reconcile terminology with the domain ownership matrix and workflow catalogue; create glossary/ADRs lazily. |

## Current project guardrails

1. Preserve current-state evidence and keep proposed universal-platform workflows separate.
2. Do not add Ideas, Research, Solution, Commercial Proposal, Client Engagement, or Workflow tables until domain boundaries, ownership, lifecycle invariants, and migration strategy are approved.
3. Treat tenant isolation and relationship integrity as domain invariants, not UI concerns.
4. Prefer bounded, test-backed implementation changes; security changes require PostgreSQL negative tests and CI evidence.
5. Reuse canonical entities and avoid duplicate sources of truth.
6. Use Wayfinder for unresolved decisions, not routine bug fixes or an implementation checklist.
7. Do not claim validation that did not run on the exact commit under review.

## Recommended sequence for the active Aqar CRM work

1. PR #121 (Phase 0 documentation and social publishing transition guards) and PR #129 (scoped BE-05 relationship integrity plus PostgreSQL regressions) are merged to `main`. PR #130 isolates the remaining Firebase token-cache expiry change and is awaiting its own CI/review.
2. Complete the historical-data integrity audit before considering composite foreign keys or any destructive cleanup.
3. Finish the action-level authorization trace across specialized API handlers and external callbacks.
4. Use `research` for OAuth, Meta data deletion, Resend delivery events, feed-token lifecycle, and Sheets proxy limits.
5. Use `grilling` and `domain-modeling` to settle universal-platform vocabulary and bounded contexts before target-schema design.
6. Use `wayfinder` for the larger platform evolution only after its destination and decision map are clear.
7. Use `prototype` for isolated UI/state questions that cannot be settled confidently from source code and diagrams.
