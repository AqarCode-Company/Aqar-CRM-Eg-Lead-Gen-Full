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

## Optional Matt Pocock skills

The following repository skills are intended to be installed at project scope. The installation is **not assumed to have run** merely because this file exists. Follow `docs/agents/matt-pocock-skills-setup.md` and execute from the repository root:

```bash
npx skills@latest add mattpocock/skills --skill=wayfinder --skill=research --skill=prototype --skill=grilling --skill=domain-modeling
```

Use:
- `wayfinder` for multi-session initiatives with unresolved destination/decision paths; keep its map in GitHub Issues.
- `research` for source-backed investigation; record evidence, date, confidence, and unknowns.
- `prototype` for isolated experiments; do not leak throwaway code into production paths.
- `grilling` to resolve business/product decisions before committing to implementation.
- `domain-modeling` for bounded contexts, entities, value objects, invariants, lifecycle, and relationships.

Do not create duplicate Wayfinder labels, maps, or issue trees before checking the existing GitHub tracker conventions and running the recommended one-time repository setup skill if adopted.
