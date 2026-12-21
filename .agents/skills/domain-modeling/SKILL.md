---
name: domain-modeling
description: Define Aqar CRM terms, ownership, lifecycle, invariants, and relationships before proposing aggregates or tables.
---
# Domain Modeling
Read docs/agents/domain.md, ownership/workflow evidence, relational ownership, actual schema, and relevant handlers. For each proposed concept define owner, lifecycle, identity, relationships, workspace/record access, transitions, audit and migration compatibility. Keep Company canonical, Opportunity a sales pipeline entity, Evidence Source the provenance owner, and Pipeline Stage distinct from reusable workflows. Do not add duplicate entities or new product tables before Phase 0 boundaries and migration strategy are reviewed. Record a resolved decision through `decision-records`, which owns the log and its format; create glossary entries only when a term genuinely needs a canonical definition.

## Type ownership and placement

Where a type lives, how strictly it is written, how a boundary value is parsed and what shape an error takes are owned by `typescript-engineering`; read it before defining or moving a type. The rule that belongs here is the domain one: what a type *means* - which aggregate it is, what its lifecycle is, what may reference it - is decided in this skill, and the type is then written where `typescript-engineering` places it.

## Ownership across applications

Splitting the frontend does not split the domain. Each aggregate keeps one owner, and the split is a boundary between readers, not a licence to fork a model.

- **One owning app per aggregate, one writer.** The owning app writes; every other app reads through a published contract. `Company`, `Contact`, `Opportunity`, `PipelineStage`, `Activity`, `EvidenceSource` and `Competitor` stay canonical and single-homed.
- **No second client or customer table.** A new app that needs "clients" reads `Company`. Creating a CRM-local `Customer` or `Client` organization entity duplicates the relationship model and breaks the audit trail.
- **Three things that look alike and are not.** `website_pricing_*` is website pricing configuration; `assistant_proposals` is an internal AI change proposal; a client-facing commercial proposal is a versioned document with its own lifecycle. Do not collapse any pair, and do not treat one as a substitute for another.
- **Proposed capabilities are not entities yet.** A research project, a solution brief, a delivery handover: verify owner, lifecycle, identity, authorization and tenant boundary before any table exists, and label it proposed until it is implemented.
- **Provenance has one home.** Evidence provenance and competitor records are not copied into a new domain to avoid a join. A duplicate copy loses the trail that makes the evidence usable.
- **Versioning is part of the model.** A versioned parent repeats its version in the child's key, as `0036` does for workflow definitions; a versioned proposal follows the same shape rather than mutating rows in place.
- **New tables still need the gate.** Ownership, lifecycle, authorization and migration review before DDL, in every app, including one that is being extracted this week.
