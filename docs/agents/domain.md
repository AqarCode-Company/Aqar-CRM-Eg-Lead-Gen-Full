# Domain Docs

## Current layout

**Layout: single-context (provisional).**

Treat Aqar CRM as one product-level bounded context with modular feature areas until research proves that a subdomain has an independently owned language, lifecycle, policy boundary, and change cadence. A feature folder or database module alone does not establish a separate bounded context.

## Before domain exploration

Read the relevant existing evidence first:

- `docs/architecture/domain-ownership-matrix.md`
- `docs/architecture/workflows-catalog-and-diagrams.md`
- `docs/architecture/current-state-assessment.md`
- `docs/database/relational-ownership-and-integrity-map.md`
- The actual table definitions and migrations for the area being changed

For API and authorization work, also read:

- `docs/architecture/api-action-catalogue-and-authorization.md`
- `docs/security/action-level-authorization-matrix.md`
- `docs/security/backend-referential-integrity-audit.md`

## Domain vocabulary and ownership rules

- **Company** is the canonical organization/prospect/client record. Do not create a parallel Client aggregate without a distinct lifecycle or permission requirement.
- **Contact** is a person associated with a Company.
- **Opportunity** is a commercial sales opportunity, not an Idea or a generic Workflow instance.
- **Pipeline Stage** is a sales-process state, not a reusable workflow engine.
- **Competitor** is a market-intelligence concept distinct from Company.
- **Evidence Source** owns provenance; Findings, Market Needs, and Market Pains must not replace source evidence.
- **Assistant Proposal** is not automatically a client-facing Commercial Proposal.
- **Workspace** is the tenant boundary derived from authenticated server identity, never client authority.

Use the existing canonical terms and owner rows in the domain ownership matrix. If code and documentation disagree, surface the contradiction and trace it before changing either.

## Glossary and decision records

No root `GLOSSARY.md` exists on this branch. Create it lazily when a domain term is resolved and needs a canonical definition, and do not turn it into implementation notes, a spec or a scratchpad.

Decisions are recorded in [the decision log](../decisions/decision-log.md), which already exists and carries owner approvals with evidence links. There is no `docs/adr/` directory and none is to be created: this section previously told agents to create `docs/adr/NNNN-<decision>.md`, which contradicted the log. The `decision-records` skill owns the format, the ID rule, the statuses and how an entry is superseded; read it before adding a row.

The Phase 0 domain matrix and workflow catalogue are evidence maps, not permission to create new product entities or migrations.
