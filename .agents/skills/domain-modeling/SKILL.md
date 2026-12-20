---
name: domain-modeling
description: Define Aqar CRM terms, ownership, lifecycle, invariants, and relationships before proposing aggregates or tables.
---
# Domain Modeling
Read docs/agents/domain.md, ownership/workflow evidence, relational ownership, actual schema, and relevant handlers. For each proposed concept define owner, lifecycle, identity, relationships, workspace/record access, transitions, audit and migration compatibility. Keep Company canonical, Opportunity a sales pipeline entity, Evidence Source the provenance owner, and Pipeline Stage distinct from reusable workflows. Do not add duplicate entities or new product tables before Phase 0 boundaries and migration strategy are reviewed. Create glossary/ADRs only when a real decision is resolved.

## Type ownership and placement
- Before moving or defining types, interfaces, enums, or related runtime constants, inventory their exports, imports, actual call sites, and owning features. Classify each as a domain entity/value, API DTO, create/update payload, filter/query, detail/aggregate, UI state, or component props. Decide placement from real usage and ownership, not from the type’s name or apparent generality.
- Keep types used by one feature under `src/features/<feature>/types/`. Keep truly cross-feature domain types under `src/types/<domain>/` (or an existing shared-types area) only when independent features actually use them.
- Keep domain entities, API request/response DTOs, form state, validation state, UI state, filters, and component props separate when their shape or lifecycle differs. Do not make one type stand in for these distinct contracts, and do not put server-specific DTOs in shared domain types without an explicit mapping.
- Prefer `const` objects with derived literal unions for new runtime-backed values instead of TypeScript `enum`s. Derive repeated string unions from one canonical object when it represents the same concept.
- A feature’s `index.ts` is its intentional public API. Export only supported feature contracts; do not create a repository-wide barrel that re-exports every feature or causes dependency cycles. Check import direction and circular dependencies before and after a move.
- Keep utility functions and behavior-bearing constants in the owning `lib`/`utils` module, not in type-definition files. During a migration, compatibility re-exports may be temporary; mark them as transitional, update all callers, verify no old imports remain, then remove them.
- Preserve project conventions and wire/API behavior during a type-only refactor. Do not move files or broaden the task until the inventory shows actual ownership and the relevant architecture evidence supports the change.

## Ownership across applications

Splitting the frontend does not split the domain. Each aggregate keeps one owner, and the split is a boundary between readers, not a licence to fork a model.

- **One owning app per aggregate, one writer.** The owning app writes; every other app reads through a published contract. `Company`, `Contact`, `Opportunity`, `PipelineStage`, `Activity`, `EvidenceSource` and `Competitor` stay canonical and single-homed.
- **No second client or customer table.** A new app that needs "clients" reads `Company`. Creating a CRM-local `Customer` or `Client` organization entity duplicates the relationship model and breaks the audit trail.
- **Three things that look alike and are not.** `website_pricing_*` is website pricing configuration; `assistant_proposals` is an internal AI change proposal; a client-facing commercial proposal is a versioned document with its own lifecycle. Do not collapse any pair, and do not treat one as a substitute for another.
- **Proposed capabilities are not entities yet.** A research project, a solution brief, a delivery handover: verify owner, lifecycle, identity, authorization and tenant boundary before any table exists, and label it proposed until it is implemented.
- **Provenance has one home.** Evidence provenance and competitor records are not copied into a new domain to avoid a join. A duplicate copy loses the trail that makes the evidence usable.
- **Versioning is part of the model.** A versioned parent repeats its version in the child's key, as `0036` does for workflow definitions; a versioned proposal follows the same shape rather than mutating rows in place.
- **New tables still need the gate.** Ownership, lifecycle, authorization and migration review before DDL, in every app, including one that is being extracted this week.
