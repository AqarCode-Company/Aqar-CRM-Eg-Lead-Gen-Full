# Repository Agent Instructions

## Start here

1. Read `docs/architecture/overview.md`.
2. Read the current-state evidence relevant to the requested change; do not infer behavior from proposed diagrams.
3. For domain work, consult `docs/architecture/domain-ownership-matrix.md` and `docs/architecture/workflows-catalog-and-diagrams.md`.
4. For persistence work, consult `docs/database/relational-ownership-and-integrity-map.md` and the actual migrations/schema.
5. For security work, consult `docs/security/backend-referential-integrity-audit.md`, `docs/security/action-level-authorization-matrix.md`, and the specific remediation note.
6. Keep `docs/roadmap/universal-platform-evolution-plan.md` explicitly proposed; do not treat its future entities as implemented.

## Non-negotiable invariants

- The authenticated server-side identity determines `workspace_id`. Never authorize from a client-supplied workspace or owner field.
- Every referenced record must be validated inside the same workspace. UI filtering is not an authorization control.
- Generic writes must preserve immutable ownership and use tenant-qualified upsert/conflict behavior.
- Publishing, approval, scheduling, and other state transitions must be conditional, concurrency-safe, and tested at the database boundary.
- Do not add Ideas, Research, Solution, Commercial Proposal, Client Engagement, or Workflow tables until the Phase 0 domain boundaries, existing capabilities, lifecycle invariants, and migration strategy are reviewed and approved.
- Reuse existing canonical entities when their meaning matches. Do not create duplicate sources of truth.
- Keep current and proposed workflows visibly distinct. Diagrams must describe verified behavior accurately.
- Preserve Arabic RTL / English LTR, responsive behavior, accessibility, and existing design-system conventions.

## Engineering workflow

- Prefer one bounded issue/PR per independently reviewable behavior change.
- Before implementation, trace the caller → service/action → handler → SQL/table → authorization → tests.
- Add negative tests for cross-workspace IDs, missing relationships, stale row versions, invalid transitions, and rollback behavior where applicable.
- Run the narrow test first, then relevant full tests, type checks, lint, migration checks, and build.
- Never report a check as passing unless it ran on the exact commit under review.
- Do not use production data, credentials, or provider side effects for local validation.
- For schema changes, require additive rollout, safe backfill, reconciliation, dual-write/change-capture where needed, explicit cutover gates, and forward-recovery planning.

## Agent skills

### Issue tracker

Issues live in this repository's GitHub Issues; use `gh` from a checkout and verify the repository target before writes. See `docs/agents/issue-tracker.md`.

### Domain docs

Use the provisional single-context domain documentation layout. Read existing ownership/workflow evidence first and create glossary/ADRs only when terms or hard-to-reverse decisions are actually resolved. See `docs/agents/domain.md`.

### Installed skill set

The following Matt Pocock skills are requested for project scope. The CLI installation is **not assumed to have run** merely because this file exists. Run from the repository root in a network-enabled developer/agent checkout:

```bash
npx skills@latest add mattpocock/skills --skill=wayfinder --skill=research --skill=prototype --skill=grilling --skill=domain-modeling
```

The upstream catalogue also recommends installing its one-time repository setup skill before first use of the other engineering skills:

```bash
npx skills@latest add mattpocock/skills --skill=setup-matt-pocock-skills
```

Follow the agent-selection prompt for the agents used by the team. Do not use global installation for this repository. Verify that the selected skill directories exist under the project agent skills directory and that the generated lock/metadata files are committed if the installer creates them. The GitHub API workflow cannot execute `npx` or create local agent-specific symlinks.

### Repository-specific usage

- `wayfinder`: multi-session initiatives with unresolved decisions; use the GitHub Issues map/ticket conventions in `docs/agents/issue-tracker.md`. Do not duplicate the implementation backlog.
- `research`: source-backed investigation; record evidence, dates, confidence, and unknowns in the existing `docs/` structure.
- `prototype`: isolated throwaway experiments; do not leak unvalidated code into production routes, migrations, or shared components.
- `grilling`: resolve product/domain decisions with the user before committing to a design; facts are researched by the agent, decisions belong to the user.
- `domain-modeling`: clarify bounded contexts, entities, value objects, invariants, lifecycle, and relationships; follow `docs/agents/domain.md`.
- Do not create duplicate Wayfinder labels, maps, or issue trees before checking the existing GitHub tracker conventions.
- No `triage` skill was requested, so no triage-label setup is included.
