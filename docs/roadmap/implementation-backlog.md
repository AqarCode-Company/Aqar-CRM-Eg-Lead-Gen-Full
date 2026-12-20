# Universal Platform Implementation Backlog

## Phase 2 — Workflow foundation

- Tracking issue: [#185](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/185).
- Implementation contract: [Workflow Engine Phase 2](../architecture/workflow-engine-phase-2-implementation.md).
- Dependency: Phase 0–1 PR #170 is merged. Workflow implementation is in draft PR #190, targeting `main`.
- First deliverable: tenant-qualified workflow schema and an explicit server API with version immutability, transactional/idempotent transitions, approvals, assignments and append-only events.
- Deferred: workflow designer UI, team/role assignment, arbitrary transition expressions, subject bindings and external side effects.
- **Current verification:** CI run [50626404679](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/actions/runs/50626404679) passed migration replay, PostgreSQL tenant-boundary tests, integration tests, typechecks and build. Vercel preview is separately blocked by the account's daily deployment quota. PR review identified the migration-number collision and schema index/cascade corrections being addressed.

**Status:** Phase 0 baseline evidence and initial security remediations are on `main`; Gate 0 remains open for the full endpoint/action authorization trace, workflow verification, and explicit architecture approval before product-domain schema work.  
**Architecture direction:** See PR #113 and `docs/roadmap/universal-platform-evolution-plan.md` on branch `docs/universal-platform-workflow-foundation`.

## Gate 0 — Complete repository baseline

- [ ] Extract all migration DDL into a canonical table/column/FK/index inventory.
- [ ] Generate current-state ERD from verified constraints.
- [ ] Trace every DB action to server handler, service caller, frontend route, and tests (initial route/service map: [Frontend-to-Backend Dependency Map](../architecture/frontend-to-backend-dependency-map.md); exact handler/SQL/test trace remains open).
- [ ] Build an endpoint/action authorization matrix including workspace and record-level checks.
- [ ] Review all open/closed PRs relevant to current modules and inspect CI status.
- [ ] Run CI-equivalent commands locally or in a disposable environment and record exact outputs.
  - 2026-12-20 evidence: `typecheck`, `typecheck:server`, `lint`, `check:docs` and `build` pass locally. Repository CI on branch `platform/phase-0-1-evidence` (run 50615827875) passed with PostgreSQL 16: migrations `0000`–`0032`, tenant audit, tenant-boundary regressions and the full suite. Local PostgreSQL, E2E and the a11y audit remain blocked in this environment. See [Phase 0 Acceptance Report](../reports/phase-0-acceptance-report.md).
- [ ] Complete conflict register with caller evidence and safe remediation plans.
- [ ] Complete the route-to-screen responsibility, navigation, and UI-state audit linked from the [Screen Responsibility Matrix](../architecture/frontend-screen-responsibility-matrix.md); close its handler/permission/recovery gaps before route or product-domain changes.
- [ ] Review the [Frontend Navigation Architecture](../architecture/frontend-navigation-architecture.md) against direct-link, mobile, keyboard, RTL/LTR, route-parent, and server-authorization evidence before changing runtime navigation.
- [ ] Review the [UI Presentation Decision Matrix](../architecture/ui-presentation-decision-matrix.md) against actual route callers, permissions, recoverability, and accessibility before consolidating screens or changing interaction patterns.
- [ ] Review the [Screen Consolidation Register](../architecture/frontend-screen-consolidation-register.md) and complete its evidence gates before deprecating routes or merging user tasks.
- [ ] Review the [Component Reuse Inventory](../architecture/frontend-component-reuse-inventory.md), confirm actual callers and ownership, and extend shared UI only when semantics and accessibility contracts match.
- [ ] Complete the [Interaction and State Matrix](../architecture/frontend-interaction-state-matrix.md) with exact route/service/handler/SQL/provider/tests for each material flow, including error and recovery paths.
- [ ] Review and approve Phase 0 docs before schema/product work.

## Phase 1 — Idea foundation

- [x] Define Idea aggregate, lifecycle, history, ownership, sector association, scoring, origin, and audience (PR #187).
- [x] Add additive migration, server API, validation, workspace authorization, audit events, and UI (PR #187).
- [ ] Specify Idea-to-ResearchProject and Idea-to-WorkflowInstance relationships after Phase 3 ownership decisions.
- [ ] Add E2E and representative-existing-database evidence for the delivered flow.

## Phase 2 — Workflow foundation

- [x] Define template, immutable version, stage, transition, and assignment models.
- [x] Add create/revise/publish APIs, version pinning, server validation, and workspace isolation.
- [x] Add runtime instances, approvals, idempotent transitions, controls, and audit events.
- [x] Add PostgreSQL tests for tenant boundaries, stale/replayed requests, approvals, pinning, and concurrent transitions.
- [ ] Complete PR review and merge after all repository gates pass.

## Phase 3 — Research intelligence

- [ ] Close Gate 0 architecture, ownership, route-to-handler authorization, and migration inventory review before product-domain schema changes.
- [ ] Decide ResearchProject's internal/client scopes and record-level access model.
- [ ] Prove how existing `evidence_sources`, `market_needs`, `market_pains`, and `competitor_findings` fit before proposing new tables.
- [ ] Define metric provenance: geography, period, unit, currency, method, source, observed date, confidence, and reviewer.
- [ ] Design research conclusions and evidence coverage views, then open a bounded implementation issue after ownership approval.

## Phase 4 — Solutions and commercialization

- [ ] Define Solution aggregate and evaluation criteria.
- [ ] Link validated problems to candidate solutions.
- [ ] Integrate with existing Opportunities.
- [ ] Add versioned CommercialProposal, pricing, currency, installments, validity, approvals, revisions, acceptance/rejection.

## Phase 5 — Client success and automation

- [ ] Map Company, Contact, Activity, Comms, templates, channels and support lifecycle first.
- [ ] Add engagement/support case entities only if the audit proves a gap.
- [ ] Enforce consent, timezone, opt-out, deduplication, retries, idempotency, and audit.

## Phase 6 — Analytics and hardening

- [ ] Lifecycle conversion and stage-duration analytics.
- [ ] Research quality and evidence freshness metrics.
- [ ] Security, performance, accessibility, responsive, RTL/LTR and regression testing.
- [ ] Operational dashboards, alerts, backup/restore and release runbooks.

## PR sequencing

Keep each PR to one coherent domain or infrastructure responsibility. Every PR must state schema/API/UI/security impact, migration and rollback plan, tests, acceptance criteria, and compatibility impact. Product-domain schema work remains blocked until Gate 0 is reviewed and canonical ownership decisions are approved; bounded security remediation and evidence improvements may proceed as separate, test-backed PRs.


## Additional Phase 0 workflow audit gates

- [ ] Validate every diagram in [Workflow Catalogue & Diagrams](../architecture/workflows-catalog-and-diagrams.md) against the complete source and integration tests.
- [ ] Record exact entry route, action name, handler, auth/tenant guard, persistence tables, outbound provider, retry behavior, and tests for every flow.
- [ ] Document the actual state machine for campaigns, extraction jobs, social publishing, chatbot conversations, and channel feeds.
- [ ] Confirm webhook signature verification, OAuth state handling, secret storage, provider scopes, and inbound event idempotency per integration.
- [ ] Verify failure/recovery paths and outbox semantics for all outbound delivery workflows.

- [ ] Complete [API Action Catalogue and Authorization Boundaries](../architecture/api-action-catalogue-and-authorization.md) for every DB action and non-DB endpoint.

- [ ] Complete the column/constraint/trigger/down-migration extraction documented in [Database Migration Object Inventory](../database/migration-object-inventory.md).
- [ ] Replay the complete migration chain against disposable PostgreSQL 16 and capture actual catalog metadata.

- [ ] Close per-handler workspace, record-level and role checks in [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md); shared Firebase authentication alone is not authorization proof.
- [ ] Reconcile all `api/` files and Express mounts against the non-DB endpoint inventory and add negative tests for every trust boundary.

- [ ] Complete the remaining high-priority API trust-boundary findings in [Non-DB Endpoint Inventory](../security/non-db-api-endpoints-and-trust-boundaries.md). API-01 header-only cron credentials and API-04 one-time workspace-bound OAuth state are implemented and tested on `main`; data-deletion fulfillment (API-03), runtime parity, and OAuth persistence/recovery evidence remain open.
- [ ] Confirm Express/Vercel route parity for OAuth, data-deletion, cron and OpenAPI endpoints.

- [x] Implement one-time, expiry-bounded, workspace/account-bound OAuth state consumption; migration `0026_social_oauth_states.sql` and replay/future-state tests are on `main` (`api/_lib/socialAccounts.ts`, `api/_lib/socialOauth.test.ts`).
- [ ] Add atomic social publish claims, leases, attempt records and ambiguous-provider-outcome reconciliation before enabling automatic retries.
- [ ] Decide and enforce who may approve social content; add role/transition tests if approval is not intentionally workspace-member-wide.
- [x] Remove query-string cron credentials; `handleSocialCron` accepts only Authorization Bearer and regression coverage rejects query credentials (commit `1f5ea608a6f29c212a8f5a2d0960f1448edcb2cd`).
- [ ] Add DB-backed tests for OAuth persistence and concurrent manual/cron publishing.


## Backend referential-integrity and tenant-boundary audit

- [x] Fix generic write ownership mutation: reject `workspace_id` / `workspaceId` on updates and prevent cross-workspace `ON CONFLICT (id)` reassignment (BE-01/BE-02; merged remediation on `main`, PRs #115–#118).
- [x] Add PostgreSQL negative integration tests for cross-tenant update/upsert attempts (BE-01/BE-02; merged on `main`).
- [x] Validate campaign target companies against the authenticated workspace and tenant-scope campaign detail joins (BE-03/BE-04; merged on `main`).
- [x] Complete server-side relationship validation for the current generic-write allowlist (BE-05): active-lookup selection, company governorate/city/area hierarchy, region parent/child country/workspace/level invariants, active-child deactivation protection, and opportunity stage/sector/code consistency. PostgreSQL regression coverage and the read-only historical audit tooling are included in PR #129. This closes scoped generic-write BE-05 only; specialized handlers and schema-wide composite FKs remain separate gates.
- [x] Add additive workspace-qualified `NOT VALID` foreign keys for campaign steps/targets/sends and job items (BE-06/BE-07), plus social calendars/posts and channel-feed nights (migration `0027_workspace_qualified_social_channel_fks.sql`, merged in PR #144). These enforce new writes without scanning or rejecting historical rows; parent composite unique indexes and rollback are included in migrations `0025` and `0027`.
- [ ] Run the aggregate-only audit against an approved read-only production/staging snapshot, classify any historical cross-workspace rows, remediate through separately reviewed data changes, then validate the deferred BE-06/BE-07 constraints. Do not mark BE-06/BE-07 fully closed until this gate passes.
- [x] Implement BE-08 lifecycle-aware generic deletion (merged in PR #134): soft-delete where supported, audited saved-view hard-delete exception, deny generic hard-delete for attachments/history/tokens, and PostgreSQL regressions. Dedicated offboarding, object-storage cleanup, retention schedules, restore, and purge workflows remain separate gates. See [Generic Delete Lifecycle Policy](../security/generic-delete-lifecycle-policy.md).
- [ ] Complete cross-workspace negative test coverage across specialized handlers and external trust boundaries (BE-09); extraction-job scoping (#143/#145), social/channel child ownership (#144), assistant evaluation retry isolation (#146), social inbox guards (#147), WhatsApp template upsert isolation (#148), social metrics/ad-read upsert isolation (#149), social-account summary isolation (#150), channel-conversation ownership (#151), and chatbot delivery-claim isolation (#152) are merged. PR #153 adds communication contact ownership, contact/company relationship validation and safe projection of legacy timeline links. Channel handoff ownership is merged in PR #154. PR #155 adds claim-before-result enforcement and idempotent outbox state transitions. Remaining assistant proposal/skill relationships, chatbot staff-send idempotency, provider credential/response handling and webhook paths need their own evidence.
- [ ] Review [Backend Referential Integrity and Authorization Audit](../security/backend-referential-integrity-audit.md) and approve remediation sequencing before product schema work.
