---
name: domain-modeling
description: Define Aqar CRM terms, ownership, lifecycle, invariants, and relationships before proposing aggregates or tables.
---
# Domain Modeling
Read docs/agents/domain.md, ownership/workflow evidence, relational ownership, actual schema, and relevant handlers. For each proposed concept define owner, lifecycle, identity, relationships, workspace/record access, transitions, audit and migration compatibility. Keep Company canonical, Opportunity a sales pipeline entity, Evidence Source the provenance owner, and Pipeline Stage distinct from reusable workflows. Do not add duplicate entities or new product tables before Phase 0 boundaries and migration strategy are reviewed. Create glossary/ADRs only when a real decision is resolved.
