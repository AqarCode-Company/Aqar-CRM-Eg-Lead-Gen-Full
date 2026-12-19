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

## Glossary and ADRs

No root `GLOSSARY.md` or `docs/adr/` directory is established on this branch. Create them lazily:

- Create `GLOSSARY.md` when a domain term is resolved and needs a canonical definition.
- Create `docs/adr/NNNN-<decision>.md` only for a hard-to-reverse decision with real alternatives and a non-obvious trade-off.
- Do not turn the glossary into implementation notes, a spec, or a scratchpad.
- Do not create a glossary per feature folder unless a genuine separate bounded context is established.
- Before creating a glossary or ADR, search for an existing canonical document and update it rather than duplicating it.

The Phase 0 domain matrix and workflow catalogue are evidence maps, not permission to create new product entities or migrations.
