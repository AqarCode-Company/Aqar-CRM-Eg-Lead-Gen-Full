# Migration Inventory (Phase 0, issue #201)

- **Status:** Evidence inventory. No source code, schema, package manifest, lockfile or workflow was changed by this phase.
- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818` (2026-12-20).
- **Epic:** #200. **This phase's ticket:** #201.
- **Method:** read the repository at the ref above (source, migrations, tests, workflows, docs) plus issues #200–#204 and the open pull-request list, then reconcile with the existing Codex architecture documents instead of duplicating them.

## Why this folder exists

The repository already holds a detailed Phase 0 record produced before the Next.js + pnpm mission: routes, screen composition, dependency map, component reuse, API action catalogue, domain ownership and conflict registers. Those documents are the evidence base and are **not** rewritten here. What was missing is the migration view of the same facts: for every route, feature, service, API action, integration and test, **which of the seven applications or which shared package owns it in the target architecture**, and where the repository does not settle that question.

These documents add that view and nothing else.

## The inventories

| Document | Answers | Issue #201 acceptance item |
|---|---|---|
| [route-inventory.md](route-inventory.md) | Every route, nested URL state, public page and shell surface, with its destination | route/feature parity matrix, route-to-app map |
| [feature-inventory.md](feature-inventory.md) | Every feature module and sub-capability, marked existing or target-state, with its destination | route/feature parity matrix, no unmapped feature |
| [service-inventory.md](service-inventory.md) | Every frontend service module, what it calls, and where it lands | API/provider dependency map |
| [api-action-catalogue.md](api-action-catalogue.md) | The 124 DB actions and the non-DB endpoints, grouped by the app that will call them | API/provider dependency map |
| [integration-inventory.md](integration-inventory.md) | Every external provider, credential, webhook and scheduled job | API/provider dependency map |
| [component-reuse-inventory.md](component-reuse-inventory.md) | Shared UI families and their destination package | shared package design |
| [app-ownership-matrix.md](app-ownership-matrix.md) | The seven apps, the shared packages, the backend, and who owns what | route-to-app map, ownership matrix |
| [existing-behaviour-baseline.md](existing-behaviour-baseline.md) | Commands, checks, tests, CI and what "parity" must mean | baseline E2E criteria |
| [risk-register.md](risk-register.md) | Migration risks, unknowns, conflicts and stop conditions | (required by the mission, section 16) |

## Evidence already in the repository (referenced, not replaced)

| Existing document | What this phase takes from it |
|---|---|
| [architecture/frontend-business-journey-baseline.md](../architecture/frontend-business-journey-baseline.md) | Verified route registry, route-to-component composition, 88-TSX import-graph pass |
| [architecture/frontend-to-backend-dependency-map.md](../architecture/frontend-to-backend-dependency-map.md) | Route → service → action map, non-DB endpoint list, open findings FE-BE-01…08 |
| [architecture/api-action-catalogue-and-authorization.md](../architecture/api-action-catalogue-and-authorization.md) | The complete 124-action catalogue and dispatcher groups |
| [architecture/domain-ownership-matrix.md](../architecture/domain-ownership-matrix.md) | Domain → storage → API → screen, and the ownership rules |
| [architecture/frontend-component-reuse-inventory.md](../architecture/frontend-component-reuse-inventory.md) | Shared UI families and reuse guidance |
| [architecture/frontend-navigation-architecture.md](../architecture/frontend-navigation-architecture.md) | Current navigation groups and entry points |
| [architecture/conflict-duplication-register.md](../architecture/conflict-duplication-register.md), [architecture/architecture-gap-analysis.md](../architecture/architecture-gap-analysis.md) | Known conflicts and gaps |
| [domain/canonical-entity-registry.md](../domain/canonical-entity-registry.md) | One owner and tenant scope per persisted concept |
| [database/documentation-register.md](../database/documentation-register.md) | Which database document to trust |
| [deployment/overview.md](../deployment/overview.md) | Runtime adapters, workflows, schedules, health checks |
| [security/action-level-authorization-matrix.md](../security/action-level-authorization-matrix.md) | Authorization evidence per action, as far as it is recorded |

## Conventions used here

- **Existing** means the capability is implemented in this repository at the inspected ref and evidence is cited. **Proposed** means the mission describes it but no implementation is verified. **Unknown** means the repository does not establish the fact; it goes to the risk register rather than being guessed.
- **Destination** is one of: `venture-studio`, `market-research`, `solution-studio`, `commercial-hub`, `crm-sales`, `delivery-success`, `growth-operations`, `packages/<name>`, `backend` (the preserved central API + PostgreSQL), or `public/legal`.
- A destination marked **decision required** means the mission text and the repository together do not settle it. It is recorded as an open question, not silently assigned.

## Limits of this phase

1. Nothing here was produced by running the application. Test counts are file counts, not results; no suite was executed in this phase.
2. No production data, credentials or provider consoles were inspected. Provider behaviour is described from the code that calls it.
3. The exact component-level caller graph, per-action SQL trace and per-handler authorization branch remain open, as recorded in the dependency map's findings FE-BE-01…08.
4. Usage telemetry does not exist in this repository, so no claim about which routes matter most is made.

## Next phase gate

Phase 1 (#202, pnpm) and Phase 2 (#203, Next.js foundation) may start once this inventory is reviewed. Any route, feature, service, action or integration that is still marked **decision required** must be settled before the app that would own it is extracted.
