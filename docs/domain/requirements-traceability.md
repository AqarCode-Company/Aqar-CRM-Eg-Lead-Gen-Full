# Requirements Traceability Matrix

- **Purpose:** Tie each target business capability to what actually exists, so a capability is never reported as delivered because a screen or a document exists.
- **Source baseline:** Repository snapshot verified 2026-12-20; implementation evidence from the 79-table registry, the 124-action dispatcher map and the frontend route inventory.
- **Status:** Phase 1 assessment. "Implemented" means code, storage and tests exist for the core behavior; "Partial" means some evidence exists but a material part is missing; "Missing" means no canonical implementation was verified.
- **Related:** [Context Map](context-map.md), [Canonical Entity Registry](canonical-entity-registry.md), [Architecture Gap Analysis](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/blob/952f0bf7af2bccc85899823af8766c9d696db6b2/docs/architecture/architecture-gap-analysis.md), [Phase 0 Acceptance Report](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/blob/952f0bf7af2bccc85899823af8766c9d696db6b2/docs/reports/phase-0-acceptance-report.md).

## 1. Status rules

1. A capability is **Implemented** only when storage, server behavior and a frontend or API consumer are verified.
2. A document, diagram or proposed ERD never raises a status.
3. A capability whose lifecycle exists only as a status column (no transitions, guards or history) is **Partial**, not Implemented.
4. An existing entity is reused only when its meaning matches; a similar name is not evidence.

## 2. Capability traceability

| Capability (master plan) | Current implementation evidence | Status | Owner context | Main gaps | Next deliverable |
|---|---|---|---|---|---|
| **A. CRM Core** — companies, contacts, leads, opportunities, activities, attachments, notes, imports, search, notifications, saved views, audit | `companies`, `contacts`, `opportunities`, `activities`, `attachments`, `saved_views`, `audit_logs`, `import_*`, `sources`, `tags`, `sectors`, `countries`, `regions`, `pipeline_stages`; generic CRUD + `companies-page`, `contacts-page`, `board`, `dashboard`, `global-search`, `notifications`; routes `/companies`, `/contacts`, `/opportunities`, `/activities`, `/imports` | **Implemented** for the current single-owner scope | C2 | Duplicate detection/merge is not a canonical CRM feature (import-level dedupe exists); no lead assignment because there is one user; per-action authorization evidence incomplete | Finish action-level authorization; define lead vs company lifecycle |
| **B. Sales & Customer Lifecycle** — intake, qualification, assignment, follow-up, opportunity, negotiation, proposal, approval, won/lost, onboarding, success, renewal, support | `opportunities` (open/won/lost/deferred), `pipeline_stages`, `prospects-*`, `activities`, `campaigns_*`, `comms_*`; no onboarding/success/renewal/support entities | **Partial** | C2, C3, C13 (candidate) | No assignment/ownership (single user), no commercial-proposal/approval lifecycle, no onboarding/success/renewal/support model; C13 not proven | Prove or reject C13 from the lifecycle trace |
| **C. Idea Management** — submission, ownership, hypothesis, validation, prioritization, approval, conversion, history | `ideas` (migration 0034), `ideas-page`/`idea-get`/`idea-save`/`idea-transition`/`idea-convert`, `/ideas` screen, audit rows on every transition | **Implemented (MVP)** | C10 | Scoring method, evidence links, and research/solution conversion targets remain | Evidence linking and conversion expansion |
| **D. Research & Market Intelligence** — projects, objectives, questions, competitor/market analysis, evidence, findings, validation, conclusions, review | `competitors*`, `evidence_sources`, `competitor_evidence_links`, `market_needs`, `market_pains`, `competitor_findings`; competitor screens and market-insights action | **Partial** | C4, C10 (proposed) | No ResearchProject lifecycle, objectives/questions/hypotheses, validation state, conclusions, review/approval, or internal/client scope with record-level access | ResearchProject design on top of existing evidence |
| **E. Solutions & Product Development** — problem-to-solution, requirements, feasibility, risk, approval, delivery | None | **Missing** | C11 (proposed) | Whole aggregate absent | Solution aggregate design |
| **F. Commercial Proposals** — templates, versions, pricing, terms, validity, approval, acceptance, revision, conversion | None for the commercial aggregate. Website `QuoteBuilder`/`ProposalSheet` and `website_pricing_*` are product-pricing configuration, not a versioned client offer | **Missing** | C11 (proposed) | Whole aggregate absent; must not reuse `assistant_proposals` | CommercialProposal design |
| **G. Workflow Engine** — definitions, versions, triggers, conditions, actions, transitions, instances, history, approvals, timers, retries, idempotency, cancellation, audit | Draft PR #190 adds versioned definitions, instances, transactional transitions, approvals, assignments and events; `pipeline_stages` remains sales-specific | **Partial** | C12 | No designer UI, multi-member assignment, timers, automation rules or external workflow side effects; PR is not merged | Complete review and merge; then design automation as a separate bounded capability |
| **H. Automation Engine** — event/scheduled/record triggers, conditions, actions, retries, dead letters, logs, controls, versioning | Scheduled pulls (`vercel.json` crons), extraction jobs (`jobs_*`), comms outbox claim/result flow, campaign approval and sending states; no rule engine | **Partial** | C3, C12 (proposed) | No trigger/condition/action model, no rule versioning, no dead-letter visibility; automation is hard-coded per feature | Define automation rules on top of the workflow runtime, not a second engine |
| **I. Communication & Integrations** — email, WhatsApp, chatbot, social, channel feeds, templates, API tokens, webhooks, external lead sources, provider adapters | `comms_events`, `comms_outbox`, `campaign_*`, `channel_*`, `chatbot*`, `social_*`, `whatsapp_templates`, `channel_feeds`, `api_tokens`; Resend email + webhook, Meta webhook/OAuth, Telegram webhook, Google Sheets proxy; `email_suppressions` | **Implemented/Partial** | C3, C6 | Provider logic is spread across feature modules rather than one adapter contract; consent/opt-out coverage is partial; `/api/db/*` has no rate limiting; some delivery paths lack atomic claims (P0-F-19) | Define provider adapter contract; close claim/idempotency gaps |
| **J. Reporting & Analytics** — CRM dashboards, funnel, conversion, lead-source, team, forecast, activity, lifecycle, automation, research, export | `dashboard` action (server SQL), `ReportsView`, social monthly report, campaign signals, competitor overview; no canonical metric definitions | **Partial** | C2, C3 | No metrics catalogue or single calculation owner; no lifecycle/research/automation analytics; no export contract verified | Metrics catalogue (Phase 7 of the repo backlog) |
| **K. Enterprise Platform Foundations** — multi-tenancy, organizations, branches, teams, roles, record access, audit, governance, localization, accessibility, storage, search, notifications, jobs, observability, backups | Workspace = Firebase uid; `api_tokens` + scopes; `audit_logs`; ar/en localization; a11y audit tooling and screenshots; `mediaStore`; global search; notifications; `jobs`; Prometheus metrics; backup/restore docs | **Partial** | C1 | No multi-user workspace, membership, teams, roles, record-level access or RLS (deferred by D-002); no branches/organizations; audit coverage is handler-dependent | Tenancy decision and role model before any enterprise feature |

## 3. Lifecycle stages (evolution plan)

| Stage | Evidence | Status |
|---|---|---|
| A. Idea | None | Missing |
| B. Research and discovery | Competitor/evidence/market intelligence primitives; no project container | Partial |
| C. Problem validation | `market_needs`, `market_pains` exist; no validation workflow | Partial |
| D. Solution engineering | None | Missing |
| E. Commercialization | `opportunities` exists; no commercial proposal | Partial |
| F. Client success | `companies`, `contacts`, `activities`, comms; no onboarding/support lifecycle | Partial |

## 4. Summary

| Status | Capabilities |
|---|---|
| Implemented | A (current scope), C (Idea MVP), I (core integrations) |
| Partial | B, D, G, H, I, J, K |
| Missing | E, F |

The Idea domain was implemented under the owner authorization recorded as D-008. Draft PR #190 implements the workflow foundation; its review and merge remain open. ResearchProject is the next design phase, beginning with Gate 0 ownership and access decisions over existing evidence, needs, pains, and competitor findings. No new product-domain schema is authorized until Gate 0 is approved.
