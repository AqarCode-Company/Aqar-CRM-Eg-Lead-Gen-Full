# Universal Business Platform Evolution Plan

- **Status:** Proposed / Architecture baseline in progress
- **Decision date:** 2026-12-19
- **Scope:** Universal business platform
- **Workflow model:** Hybrid (versioned templates + controlled per-instance customization)
- **Research scope:** Internal and client research
- **Implementation rule:** Audit and reuse existing capabilities before adding entities, APIs, screens, or migrations.

## 1. Executive direction

Evolve AqarCode CRM into a universal business discovery, intelligence, solution, commercial, and client-success platform. The platform must support hospitality, real estate, travel, healthcare, and future domains without hard-coding one industry into the core.

The lifecycle is:

**Idea → Research → Problem Validation → Solution → Commercial Proposal / Opportunity → Client Engagement → Client Success**

A workflow engine coordinates the lifecycle. Domain entities remain the sources of truth; workflow records orchestration and history rather than duplicating business data.

## 2. Approved product decisions

1. **Universal scope:** Any business domain can be represented through reusable sector/domain classification and configurable templates.
2. **Hybrid workflow:** Start from versioned templates, then allow controlled customization of stages, fields, assignments, and transitions for an individual workflow instance.
3. **Dual research:** Support internal research and client-specific research. Sharing/reuse must respect workspace, record-level authorization, confidentiality, and evidence provenance.

## 3. Non-negotiable architecture principles

- Preserve the existing React 19 + TypeScript, authenticated server-side API, PostgreSQL/Neon, Firebase Auth, Express/Vercel runtime adapter architecture unless an evidence-based ADR approves a change.
- Keep the modular-monolith approach. Do not introduce microservices as part of this initiative.
- Treat `workspace_id` and verified server-side identity as security boundaries. Never trust a client-supplied workspace identifier for authorization.
- Reuse existing entities and APIs when their semantics match. Do not create parallel tables or screens to rename an existing concept.
- Every research claim/metric must retain source, collection date, scope, method, and confidence/verification state where applicable.
- Preserve auditability: lifecycle transitions, approvals, proposal revisions, and automation outcomes must be traceable.
- Use additive, backward-compatible database migrations. No destructive cleanup until dependencies, data, and rollback paths are documented.
- Keep Arabic RTL and English LTR, accessibility, responsive behavior, and current design-system conventions.
- Keep business status separate from workflow execution status.

## 4. Domain boundaries and ownership

| Domain | Canonical responsibility | Existing capability / decision |
|---|---|---|
| Sector classification | Business domain and taxonomy | Reassess and extend existing `sectors`; do not create a duplicate taxonomy |
| Ideas | Hypotheses, origin, intent, audience, lifecycle | New `ideas` domain |
| Research projects | Research scope, objective, ownership, progress | New orchestration entity; reuse existing intelligence/evidence |
| Market needs and pains | Validated needs and problems | Extend existing `market_needs` / `market_pains` |
| Evidence | Source provenance and evidence records | Reuse existing `evidence_sources` and evidence links |
| Competitors | Competitor identity and observations | Reuse existing `competitors`, services, pricing, findings, links |
| Solutions | Candidate ways to address validated problems | New domain after problem/evidence mapping |
| Opportunities | Sales pipeline and conversion | Reuse existing `opportunities` |
| Companies / contacts | Organization and people records | Reuse existing `companies` / `contacts` |
| Commercial proposals | Versioned client-facing scope and commercial terms | New explicit commercial entity; keep separate from AI/assistant proposals |
| Client engagement | Post-sale relationship and delivery lifecycle | Add only after mapping existing customer/project/activity records |
| Activities and communications | Timeline, tasks, messages, follow-ups | Reuse existing activities/comms/templates; extend through adapters |
| Workflow | Templates, versions, instances, transitions, approvals, events | New orchestration domain |
| Automation | Trigger, conditions, action, schedule, delivery/idempotency | Extend existing comms/jobs only after inventory |

### 4.1 Important semantic distinctions

- Idea is not an Opportunity.
- Problem is not an Evidence item or a raw Finding.
- Competitor is not a Company; preserve the existing separation and linking model.
- Research Project organizes research; it does not replace Market Intelligence.
- Assistant Proposal is not automatically a Commercial Proposal.
- Workflow status is not the same as Idea, Research, Opportunity, or Client status.
- A Client may already be represented by a Company record. Do not introduce a duplicate Client table without a proven lifecycle/data requirement.

## 5. Target lifecycle

### Stage A — Idea management
Create, classify, relate, score, review, approve, hold, reject, validate, or archive ideas. Capture origin (user-created, customer feedback, competitor gap, research finding, support issue, or other), hypothesis, target audience, owner, and priority.

### Stage B — Research and discovery
A Research Project is either internal or client-scoped. Capture market size estimates, segments, trends, demand, regulatory/technology context, needs, pains, competitor observations, and conclusions. Distinguish verified facts, estimates, and hypotheses.

### Stage C — Problem validation
Link each problem to affected segments, severity, frequency, business impact, existing workarounds, evidence, validation status, and willingness-to-pay signals. A single idea can reveal multiple problems; a problem can have multiple evidence records and solution candidates.

### Stage D — Solution engineering
Evaluate product, custom development, integration, consulting, marketing, and operational solutions. Capture feasibility, scope, complexity, costs, expected benefits, assumptions, risks, differentiation, and measurable outcomes.

### Stage E — Commercialization
Connect selected solutions to existing Opportunities and create versioned Commercial Proposals. Capture scope, deliverables, pricing, currency, payment schedule/installments, validity, delivery timeline, approvals, revisions, acceptance/rejection, and outcome reasons.

### Stage F — Client success
Use existing Company, Contact, Activity, and Comms capabilities for onboarding, delivery follow-up, support, feedback, renewals, retention, and expansion. Add Client Engagement or Support Case entities only after confirming no existing canonical entity can own those responsibilities.

## 6. Hybrid workflow engine

Separate reusable definitions from runtime execution.

### Proposed entities (logical, not approved SQL names)

- WorkflowTemplate
- WorkflowTemplateVersion
- WorkflowStageDefinition
- WorkflowTransitionRule
- WorkflowInstance
- WorkflowStageRun
- WorkflowAssignment
- WorkflowApproval
- WorkflowEvent

### Required behavior

- Templates are versioned; published versions are immutable.
- New instances pin to a specific template version.
- Per-instance customization is explicit and auditable; it must not mutate the template or other instances.
- Support sequential and, where justified, parallel stages; conditional transitions; required fields; assignments; due dates; approvals; pause/resume; cancellation; controlled reopen; and event history.
- Transitions must validate current state, actor authorization, required data, and approval conditions server-side.
- Transitions must be transactional and idempotent to prevent duplicate advancement or duplicate side effects.
- Workflow execution coordinates domain records; it must not become a generic JSON database for business entities.
- Provide safe template migration for existing instances only through an explicit, reviewed operation.

## 7. Research and evidence model

ResearchProject should contain scope (internal/client), objective, owner, status, time range, and optional links to Idea, Company, and Opportunity. Client research must have a valid client context and record-level access control.

Market metrics should capture metric type, geography, period, value, unit, currency where applicable, estimate range, methodology, source, observed date, confidence, and reviewer. Never display an unsupported market-size number as a verified fact.

Reuse existing Evidence Sources and competitor evidence links. Extend link types or association tables only when current relationships cannot express the required provenance. Reuse must retain source attribution, freshness, confidentiality, and permissions.

## 8. Data and API strategy

- Inventory all current migrations, tables, constraints, indexes, collections/adapters, API actions, frontend services, route screens, and background jobs.
- Produce a canonical entity ownership matrix before schema changes.
- Prefer domain-focused service modules behind the existing API/runtime adapters; do not break the current API contract without a compatibility plan.
- Validate input with the project's existing validation conventions.
- Enforce tenant/workspace scope and authorization on every server-side read and write.
- Add indexes based on query patterns and explain plans, not speculation.
- Add audit events for material lifecycle changes.
- Use additive migrations, backfills with checkpoints, and rollback/forward-recovery instructions.
- Do not store secrets, tokens, or sensitive client research in frontend code or public artifacts.

## 9. Cleanup and conflict-resolution policy

Cleanup is required, but must be evidence-driven:

1. Find duplicate concepts, duplicate UI routes, overlapping API actions, stale docs, dead code, and unused schema objects.
2. For each suspected conflict, identify callers, data ownership, migration history, tests, and external dependencies.
3. Choose one canonical implementation and document the decision.
4. If data is involved, design a deterministic merge/backfill and verify row counts and referential integrity.
5. Deprecate old APIs/UI paths with compatibility where needed.
6. Remove obsolete code only after usage checks, tests, and rollback strategy.
7. Never drop or rename production tables/columns as a speculative cleanup.
8. Do not delete working features merely because a new architecture proposes a different name.

Deliver a Conflict & Duplication Register with: item, locations, evidence, impact, canonical owner, proposed action, migration/backfill, tests, and status.

## 10. Phased implementation roadmap

### Phase 0 — Repository and architecture baseline (first)
- Map repository structure, feature routes, services, API actions, database schema, migrations, jobs, auth, permissions, tests, and deployment.
- Trace existing records and relations for sectors, companies, contacts, competitors, evidence, market needs/pains, findings, opportunities, activities, comms, assistant proposals, and campaigns/ICP.
- Produce current-state ERD and API/feature inventory.
- Produce `docs/architecture/architecture-gap-analysis.md` with evidence-backed gaps, impact, confidence, dependencies, remediation, tests, and approval gates.
- Produce Domain Ownership Matrix, Conflict & Duplication Register, and Architecture Gap Analysis.
- Record unresolved questions and risks. No product schema changes in this phase.

### Phase 1 — Idea foundation
- Confirm sector taxonomy reuse.
- Implement Idea domain, relations, lifecycle, history, scoring, permissions, API, UI, and tests.
- Keep idea creation independent from workflow execution.

### Phase 2 — Workflow foundation
- Implement template versioning, definitions, instances, stage runs, transitions, approvals, assignments, and events.
- Add one end-to-end template for validation without hard-coding industry behavior into the engine.

### Phase 3 — Research intelligence
- Implement Research Projects and internal/client scopes.
- Extend existing needs/pains/evidence/competitor capabilities.
- Add metrics, provenance, validation, and research conclusions.

### Phase 4 — Solution and commercial
- Implement Solutions and evaluation.
- Integrate with existing Opportunities.
- Implement versioned Commercial Proposals and pricing/payment terms.

### Phase 5 — Client success and automation
- Map existing activities/comms first.
- Add only missing engagement/support lifecycle capabilities.
- Implement consent-aware, idempotent, auditable automation.

### Phase 6 — Unified analytics and hardening
- Add lifecycle analytics, conversion, research quality, workflow duration, retention, and operational metrics.
- Complete security, performance, accessibility, localization, and end-to-end regression testing.

## 11. Definition of Done

A phase is not complete because a screen exists. It is complete only when:

- Migrations work against both a clean database and a representative existing database.
- Existing records are preserved and mapped correctly.
- Server-side validation, authentication, authorization, and workspace isolation are tested.
- API contracts and error behavior are documented.
- Unit, integration, and relevant E2E tests pass.
- No material regression exists in existing CRM flows.
- Arabic RTL, English LTR, responsive, keyboard, and accessibility behavior are verified.
- Observability and audit events cover critical operations.
- Documentation, rollback/forward recovery, and release notes are updated.
- PR review conversations are resolved and CI is green.

## 12. First deliverables

Before any implementation migration, deliver:

1. Current-state architecture and ERD.
2. Domain Ownership Matrix.
3. Conflict & Duplication Register.
4. Architecture Gap Analysis.
5. Target-state logical ERD.
6. API boundary map.
7. Migration and compatibility strategy.
8. Ordered implementation backlog with dependencies and acceptance criteria.

## 13. Explicit non-goals

- No microservices migration.
- No rewrite of the current frontend/backend stack.
- No duplicate CRM, competitor, evidence, activity, or communications modules.
- No destructive database cleanup during Phase 0.
- No automatic migration of active workflows when templates change.
- No unverified AI-generated research claims presented as facts.
- No mass outbound automation without consent, deduplication, and audit controls.
