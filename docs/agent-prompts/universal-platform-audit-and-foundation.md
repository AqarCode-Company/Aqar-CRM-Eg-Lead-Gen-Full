# AI Agent Execution Prompt — Universal Platform Audit & Foundation

**Repository:** `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`  
**Primary plan:** `docs/roadmap/universal-platform-evolution-plan.md`  
**Branch:** `docs/universal-platform-workflow-foundation` (for this planning PR; create a fresh feature branch from the latest main for implementation)  
**Role:** Principal Software Architect, Senior Full-Stack Engineer, PostgreSQL Data Architect, Security Engineer, QA Lead.

## Mission

Audit the existing repository deeply, reconcile it with the approved Universal Business Platform direction, identify and safely clean obsolete/conflicting implementations, and prepare a production-grade development foundation. The target is a universal platform with a hybrid workflow engine and both internal and client research.

**Do not blindly implement the entire roadmap. Start with a complete evidence-based audit, then execute only the approved Phase 0 deliverables. Do not invent files, tables, APIs, dependencies, or current behavior.**

## Approved decisions

- Universal platform for any business domain.
- Hybrid workflow: versioned reusable templates plus controlled per-instance customization.
- Internal and client-specific research, with strict authorization and controlled knowledge reuse.
- Existing modular-monolith architecture remains the baseline unless an ADR supported by evidence approves a change.
- Reuse canonical existing modules; do not duplicate concepts.

## Required working method

1. Read the roadmap and all repository guidance first: `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, package scripts, architecture docs, database docs, API conventions, security docs, and test instructions where present.
2. Inspect the actual current branch, working tree, latest main, open PRs/issues, CI state, and recent migrations before modifying anything. Do not assume prior audit results are still current.
3. Build an inventory of frontend routes/features/components, API actions/handlers, service/adapters, DB tables/views/functions/indexes/constraints, migrations, background jobs/webhooks, auth/RBAC, tests, and deployment/runtime entry points.
4. Trace end-to-end data ownership and call paths for at least: sectors, workspaces, companies, contacts, competitors, competitor services/pricing/findings, evidence sources and links, market needs/pains, opportunities, activities, campaigns/ICP, communications/templates, assistant proposals, and related modules actually found.
5. Produce an evidence-backed current-state ERD and map each entity to its canonical table, API owner, frontend feature, workspace/security boundary, and callers.
6. Detect duplication and conflicts across schema, API actions, services, UI routes, types, docs, and jobs. Distinguish true duplication from legitimate read models, adapters, history, and different bounded contexts.
7. Before cleanup, document every candidate with evidence, references/callers, data impact, canonical owner, proposed action, migration/backfill, tests, and rollback.
8. Implement Phase 0 documentation only unless a small, clearly safe documentation fix is required. Do not add new product tables, destructive migrations, or speculative refactors in Phase 0.
9. Present the audit findings and proposed cleanup plan before making any destructive or behavior-changing code changes. If user approval is required by repository policy or the risk is material, stop and request approval.
10. Work in small commits and keep the branch focused. Never overwrite concurrent work. Rebase/update only after checking branch divergence and preserving others' commits.

## Required Phase 0 deliverables

Create or update these documents using the repository's existing documentation conventions:

- `docs/architecture/current-state-assessment.md`
- `docs/architecture/architecture-gap-analysis.md`
- `docs/architecture/domain-ownership-matrix.md`
- `docs/architecture/conflict-duplication-register.md`
- `docs/architecture/target-state-logical-erd.md`
- `docs/architecture/api-boundaries.md`
- `docs/architecture/migration-compatibility-strategy.md`
- `docs/roadmap/universal-platform-evolution-plan.md` (refine, do not contradict approved decisions)
- `docs/roadmap/implementation-backlog.md`

If the repository already has an equivalent authoritative document, update/link it instead of creating a duplicate.

### Current-state assessment must include

- Exact commit SHA and date inspected.
- Actual stack/runtime and deployment topology.
- Existing modules and verified responsibilities.
- Actual database schema and migration ordering.
- Authentication, workspace isolation, authorization, and sensitive-data handling.
- API conventions, validation, error handling, and rate limiting where present.
- Existing test suites and baseline results (include commands and observed output; never claim a test passed if it was not run).
- Risks, unknowns, and confidence level for each finding.

### Architecture gap analysis must include

- Current-state capability/architecture versus the approved target-state requirement.
- A unique gap ID, domain, evidence (file/table/API/route/migration references), severity, business/security impact, confidence, and unresolved assumptions.
- The canonical owner and affected modules/data boundaries.
- Recommended remediation, dependencies, migration/backfill needs, test strategy, rollback/forward-recovery, and approval gate.
- A clear distinction between confirmed gaps, proposed capabilities, and unknowns; do not present proposals as existing behavior.

### Ownership matrix must include

For every relevant entity: canonical owner, existing table(s), API/service owner, frontend route/feature, workspace scope, relationships, known duplicate representations, and action (reuse/extend/new/deprecate).

### Conflict register must include

- Unique conflict ID.
- Exact file/table/API/route references.
- Evidence and callers.
- Severity and user/data impact.
- Canonical implementation.
- Recommended action: keep, consolidate, adapt, deprecate, remove, or investigate.
- Data migration/backfill and compatibility needs.
- Test and rollback requirements.
- Status and approval dependency.

### Logical ERD must distinguish

- Verified existing entities.
- Proposed entities.
- Proposed relationships.
- Unresolved relationships.
- Do not represent proposed entities as if they already exist.
- Show workspace boundaries and avoid unsupported cardinality assumptions.

## Target architecture guardrails

### Idea domain
An Idea captures title, description, hypothesis, origin, target audience, sector classification, owner, priority, lifecycle, and history. Idea status must remain distinct from workflow status. One idea may have multiple research projects and workflow instances.

### Research domain
ResearchProject supports internal/client scope and links to Idea, and optionally Company/Opportunity when justified. Research metrics/findings must preserve geography, period, units, method, source, observed date, confidence, and validation state. Client research requires record-level access control.

### Problem and evidence
Reuse existing market needs/pains and evidence structures where semantically valid. A problem may have multiple evidence records and multiple solution candidates. Never duplicate evidence sources.

### Solution and commercial domains
Solutions represent candidate responses to validated problems. Commercial Proposals are versioned client-facing offers and must remain distinct from assistant-generated proposals. Integrate with existing Opportunities instead of replacing them.

### Workflow engine
Separate template, immutable template version, stage definitions, transition rules, runtime instance, stage runs, assignments, approvals, and events. Per-instance customization must be explicit and auditable. Transitions require server-side authorization, required-field validation, transaction safety, and idempotency. Workflows orchestrate domain entities; they do not replace them.

### Client success and automation
Reuse Company, Contact, Activity, Comms, and message templates. Add engagement/support entities only if the audit proves a lifecycle gap. Automation must enforce consent, timezone, idempotency, deduplication, audit logging, retry policy, and opt-out.

## Cleanup safety rules

- Never drop/rename production tables or columns during audit.
- Never delete code based only on name similarity or apparent lack of use.
- Verify references, dynamic imports, route registration, migrations, external integrations, tests, and runtime behavior.
- Preserve backward compatibility or document a staged deprecation plan.
- For data consolidation, define deterministic mapping, backup, row-count checks, FK validation, dry-run, and rollback/forward recovery.
- Keep existing user data, audit history, and evidence provenance.
- Do not run production data mutations.
- Do not expose secrets, tokens, customer PII, or private research in docs, logs, screenshots, or PR descriptions.

## Testing and quality gates

Run the repository's actual available commands, identified from package scripts and CI configuration. At minimum, where supported:

- typecheck
- lint
- unit tests
- integration tests
- build
- relevant E2E tests
- migration validation against clean and representative existing schemas
- security/authorization/workspace isolation tests
- RTL/LTR and responsive checks for affected UI

Record exact commands, environment prerequisites, and results. Do not modify unrelated failing tests to make the baseline appear green.

## Implementation sequence after Phase 0 approval

1. Idea foundation.
2. Workflow template/version foundation.
3. Workflow runtime, transitions, approvals, and event history.
4. Research projects and metrics.
5. Problem validation and evidence integration.
6. Solutions and evaluation.
7. Commercial proposals and opportunity integration.
8. Client success and consent-aware automation.
9. Unified analytics and hardening.

For each implementation PR: state scope, dependencies, schema changes, API changes, UI changes, security implications, migration/rollback plan, tests, and acceptance criteria. Keep one coherent responsibility per PR.

## Final response required from the agent

Return:

1. Repository commit inspected.
2. Exact files and modules reviewed.
3. Verified current-state architecture.
4. Current-state ERD and ownership summary.
5. All confirmed conflicts/duplicates, with evidence.
6. Safe cleanup plan, explicitly separating safe now vs approval-required.
7. Proposed target-state changes and unresolved decisions.
8. Phase 0 docs created/updated, including the Architecture Gap Analysis.
9. Commands run and exact test/build results.
10. Recommended next PR, with ordered file-level implementation tasks.

**Definition of success:** a developer or coding agent can understand the current system, identify canonical ownership, avoid duplicate implementations, and begin the next phase without guessing or breaking existing CRM workflows.
