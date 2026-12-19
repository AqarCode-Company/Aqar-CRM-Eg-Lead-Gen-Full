# Matt Pocock engineering skills — repository setup

This repository uses the GitHub Issues tracker and keeps architecture/domain evidence under `docs/`. Install these skills at **project scope** so the team can share the same engineering workflow.

## Install the requested skills

Run from the repository root with Node.js **22.20 or newer**:

```bash
npx skills@latest add mattpocock/skills --skill=wayfinder --skill=research --skill=prototype --skill=grilling --skill=domain-modeling
```

The Skills CLI installs to the current project by default. Follow its agent-selection prompt for the coding agents used by the team; do not use global (`-g`) installation for this repository.

Verify the install:

```bash
npx skills list
npx skills check
```

Update later with:

```bash
npx skills update wayfinder research prototype grilling domain-modeling
```

> The install command must be run in a developer/agent workspace with network access. A GitHub contents API session cannot execute `npx` or create the CLI's agent-specific symlinks. This file records the reproducible project setup; it is not evidence that the CLI installation has already run.

## One-time repository integration

Matt Pocock's skill catalogue also provides `setup-matt-pocock-skills`, which is intended to configure a repository's issue tracker, triage labels, and domain-document layout before using the engineering flows. It was not included in the five requested skills. If adopting that full workflow, install and run it once as a separate explicit setup step.

The issue tracker for this repository is:

- Provider: GitHub Issues
- Repository: `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`
- Tracker URL: https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues
- Architecture baseline: `docs/architecture/overview.md`
- Workflow catalogue: `docs/architecture/workflows-catalog-and-diagrams.md`
- Domain ownership: `docs/architecture/domain-ownership-matrix.md`
- Security baseline: `docs/security/backend-referential-integrity-audit.md`

When the Wayfinder workflow is configured, use a single map issue labelled `wayfinder:map` and typed child issues labelled `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`. Do not create labels or map issues until the one-time setup skill has checked the repository's existing labels and tracker conventions; avoid duplicate labels and duplicate work items.

## How the five skills fit this repository

| Skill | Use it for | Repository-specific guardrail |
|---|---|---|
| `wayfinder` | Multi-session initiatives whose destination and decision path are not yet clear. | Map decisions as GitHub issues; do not turn the map into a duplicate implementation backlog. Keep security hotfixes as bounded tasks, not a Wayfinder map. |
| `research` | Delegated research against official docs, source code, provider specifications, and first-party APIs. | Save one cited Markdown result under the existing `docs/` structure. Separate verified current behavior from recommendations and unknowns. |
| `prototype` | Throwaway experiments to answer a specific UI, state, or domain-design question. | Keep prototypes isolated from production routes, data, migrations, and shared components. Promote only validated decisions into production work. |
| `grilling` | Resolve product/domain decisions through focused questions before committing to a design. | Treat business rules and policy choices as human decisions; do not infer approval from existing implementation or AI-generated diagrams. |
| `domain-modeling` | Clarify bounded contexts, entities, value objects, invariants, lifecycle, and relationships. | Reconcile terms with the existing domain ownership matrix and workflow catalogue. Update a glossary/ADR only after checking for an existing canonical document. |

## Current project guardrails

1. **Preserve current-state evidence.** Existing workflows and the proposed universal platform must remain separately labelled.
2. **No premature schema.** Do not add Ideas, Research, Workflow, or other universal-platform tables until Phase 0 findings, domain boundaries, ownership, and migration strategy are approved.
3. **Tenant isolation is a domain invariant.** Every relationship must be checked for workspace ownership; client-side reference data is never authorization.
4. **Prefer vertical, test-backed changes.** Security and relationship changes require PostgreSQL negative tests, transaction rollback assertions, and CI evidence.
5. **No duplicate sources of truth.** Link to existing architecture/security documents rather than copying their contents into skill notes.
6. **One bounded decision at a time.** A Wayfinder map is for decisions; once the route is clear, hand off to a spec/ticket/implementation flow.
7. **Do not claim validation that did not run.** Record actual CI, preview, browser, and database evidence separately.

## Recommended sequence for the active Aqar CRM work

1. Finish review of the current tenant-write remediation and its PostgreSQL evidence.
2. Complete the remaining relationship/authorization inventory (including sector-stage compatibility and hierarchical region consistency) before designing new universal entities.
3. Use `research` for external/provider questions (OAuth, Meta deletion, Resend delivery events, feed tokens, Sheets limits).
4. Use `grilling` + `domain-modeling` to resolve the universal platform's vocabulary and bounded contexts.
5. Use `wayfinder` only for the larger multi-session platform evolution once its destination and issue-tracker setup are clear.
6. Use `prototype` for isolated UI/state questions that cannot be settled confidently from diagrams or written rules.
