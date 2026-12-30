# Repository Workflow Catalogue & End-to-End Diagrams

**Baseline:** `main` commit `0a119a513f652ecd46b640f83cf216ffa1f3b042`  
**Prepared on:** `chore/universal-platform-phase-0-audit`  
**Purpose:** Explain the existing operational workflows, their main code boundaries, persisted concepts, failure paths, and the proposed universal-platform lifecycle.  
**Status:** Source-backed architectural map, not a runtime trace. The exact route-to-action dispatch and every authorization branch still require completion in the Phase 0 action matrix.

> Diagram convention: solid nodes are verified repository components or existing persisted concepts; nodes labelled **proposed** are target-state concepts and do not exist as verified tables. Where an exact transport route is not proven from the inspected source, the diagram deliberately says “authenticated API adapter” instead of inventing a URL.

## 1. System-wide request, identity, tenant and persistence workflow

The product is a React/TypeScript client with shared service modules, an Express runtime and Vercel function adapters. Shared server-side handlers use PostgreSQL through `pg`. The database layer maintains a workspace-scoped collection map and injects the authenticated workspace scope into generic operations. The generic write path has a demo/read-only guard; specialized action handlers must enforce their own demo policy, so this is not a blanket guarantee for every write path.

```mermaid
flowchart TD
  A[User opens React application] --> B[Firebase client authentication]
  B --> C[Feature route and service module]
  C --> D[Authenticated HTTP/API adapter]
  D --> E{Runtime entry point}
  E -->|Local/Express| F[server.ts]
  E -->|Vercel| G[api/* function adapter]
  F --> H[Shared api/_lib handler]
  G --> H
  H --> I[Verify identity / resolve AuthUser]
  I --> J[Resolve workspace context]
  J --> K{Operation allowed?}
  K -->|No identity| X[401 response]
  K -->|Wrong workspace or forbidden| Y[403 / scoped not-found]
  K -->|Allowed read| L[Workspace-scoped query]
  K -->|Generic CRUD write| M[Ensure workspace / generic demo guard]
  K -->|Specialized action| S[Action-specific authorization and demo policy]
  M --> N[Parameterized SQL / transaction as required]
  S --> N
  L --> O[PostgreSQL crm schema]
  N --> O
  O --> P[Map result to API response]
  P --> Q[React service updates feature state]
```

### Explanation

1. Authentication establishes the caller identity; the browser-provided workspace identifier must not be treated as authoritative.
2. Server handlers resolve the caller's workspace from trusted auth context.
3. Generic collection operations use the collection-to-table map in `api/_lib/db.ts`; specialized domains use their own modules.
4. Audited workspace-owned reads and writes must include server-side workspace scope. BE-01/02 generic ownership writes, BE-03/04 campaign targets, and BE-05 allowlisted generic relationships have dedicated regression coverage; specialized handlers and external callbacks still require action-by-action verification.
5. The generic CRUD write layer contains an explicit demo-workspace read-only guard. Specialized actions such as campaign save use their own handlers and must be checked independently; do not infer universal demo immutability from the generic guard.
6. Successful writes should be covered by audit/history behavior appropriate to the domain. A generic CRUD audit entry and a business lifecycle event are not interchangeable.
7. The final response is mapped back through the client service to the relevant feature screen.

**Review focus:** complete the action-by-action map from `api/_lib/dbActions.ts` to handlers, auth guards, SQL, service call sites, route components and tests. This diagram is the shared boundary model, not proof that every action has identical guard coverage.

## 2. Core CRM lifecycle: company, contact, opportunity and activity

Verified client-side operations include company CRUD, duplicate checks, contact CRUD, opportunity creation and stage transitions, activity creation, follow-up completion/rescheduling, attachments and audit-log reads. Core tables are defined in migration `0000`.

```mermaid
flowchart TD
  A[Prospect or company discovered] --> B[Search / duplicate detection]
  B --> C{Possible duplicate?}
  C -->|Yes| D[Review existing company]
  C -->|No| E[Create company]
  D --> F[Open company detail]
  E --> F
  F --> G[Add or update contacts]
  G --> H[Create opportunity]
  H --> I[Assign pipeline stage]
  I --> J[Track value, status and owner]
  J --> K[Create activity / follow-up]
  K --> L{Follow-up completed?}
  L -->|No| M[Keep due item visible]
  L -->|Yes| N[Complete and optionally schedule next]
  N --> O[Advance opportunity stage when justified]
  O --> P[Company timeline / dashboard / reports]
```

### Entity responsibilities

- **Company:** organization/prospect/client record. Do not create a parallel Client entity until a distinct lifecycle or permission requirement is proven.
- **Contact:** person associated with a company.
- **Opportunity:** a commercial sales opportunity; not an Idea or a generic workflow instance.
- **PipelineStage:** sales pipeline state. It must not be repurposed as universal workflow stage.
- **Activity:** call, meeting, note, task or follow-up record attached to the relevant business context.
- **AuditLog:** records actor and changes; it is not a replacement for domain-specific state history.

### Important transitions

Company lifecycle and opportunity lifecycle are different. An opportunity stage transition should validate that the stage belongs to the caller's workspace and the target opportunity is in that same workspace. Follow-up completion/rescheduling should preserve the previous activity and create a traceable next activity rather than silently rewriting history.

## 3. Prospect qualification workflow

The prospect module exposes overview/list operations and a stage-setting operation. Stage codes are grouped into buckets such as likely, responded, implemented and excluded.

```mermaid
flowchart TD
  A[Prospects in workspace] --> B[Build stage-code set]
  B --> C[Filter / search / paginate]
  C --> D[Prospect list and overview]
  D --> E[User reviews prospect]
  E --> F[Set prospect stage]
  F --> G{Stage code valid?}
  G -->|No| H[Validation error]
  G -->|Yes| I[Persist stage change]
  I --> J[Recompute bucket / overview]
```

A stage change moves the company and its opportunities together, except opportunities already won: those keep their stage and status, and are changed from the opportunities screen only.

**Design note:** prospect buckets are a qualification view over stage codes. They should not be mistaken for an independent CRM entity or the proposed universal Workflow Engine.

## 4. Spreadsheet and bulk-import workflow

The import service supports file validation, spreadsheet parsing, workbook-sheet switching, public Google Sheets retrieval, pasted table parsing, column mapping suggestions, row analysis, batch execution, undo, batch history and reusable mapping templates. Migration `0000` defines import batches, rows and mapping templates.

```mermaid
flowchart TD
  A[Choose file / Google Sheet / pasted data] --> B[Validate source type and size]
  B --> C{Source valid?}
  C -->|No| X[Reject with validation feedback]
  C -->|Yes| D[Parse workbook or table]
  D --> E[Select sheet / headers]
  E --> F[Suggest or load mapping template]
  F --> G[User confirms field mapping]
  G --> H[Analyze rows]
  H --> I[Classify valid, warning and invalid rows]
  I --> J[Preview changes and duplicate candidates]
  J --> K{User confirms execution?}
  K -->|No| Z[Discard preview]
  K -->|Yes| L[Create import batch]
  L --> M[Persist row outcomes and CRM writes]
  M --> N[Batch summary / history]
  N --> O{Undo requested?}
  O -->|Yes| P[Undo eligible batch effects]
  O -->|No| Q[Keep imported records]
```

### Operational safeguards

- Enforce source size and row-count limits before expensive parsing.
- Treat column mapping as explicit user-approved input; never silently infer destructive field mappings.
- Preserve batch and row-level outcomes so partial success is visible.
- Undo must be bounded by the batch's recorded effects and must not overwrite subsequent user edits.
- Mapping templates are workspace-owned reusable configuration, not global defaults unless explicitly designed as such.
- Public Google Sheets fetching is a separate trust boundary; validate URL shape and fetched content.

## 5. Competitor intelligence and market evidence workflow

Migration `0001` creates competitors, competitor services, market presence, digital presence, technology claims, pricing observations, reviews, evidence sources, competitor-evidence links, competitor-company links, market needs, market pains and competitor findings.

```mermaid
flowchart TD
  A[Create or import competitor] --> B[Capture identity and market context]
  B --> C[Record services / presence / digital footprint]
  C --> D[Capture pricing, reviews and technology claims]
  D --> E[Create evidence source]
  E --> F[Link evidence to competitor observation]
  F --> G[Analyze market needs and pains]
  G --> H[Create competitor finding]
  H --> I{Finding linked to company or competitor?}
  I -->|Competitor| J[Competitor intelligence view]
  I -->|Company| K[Company relationship / comparison]
  I -->|Both / neither| L[Retain explicit optional links]
  J --> M[Compare / insights / review]
  K --> M
  L --> M
  M --> N[Decision or follow-up activity]
```

### Data integrity rules

- Competitor and Company are separate aggregates; `competitor_company_links` is an explicit relation.
- EvidenceSource is provenance. Do not copy claims into findings without source and observation context.
- MarketNeed and MarketPain are distinct research concepts and may link to evidence.
- A finding is an interpreted conclusion, not the evidence itself.
- Before generalizing competitor evidence links to arbitrary entity types, inspect all existing constraints and consumers.

## 6. Assistant, provider configuration and proposal-application workflow

The assistant module includes workspace settings, provider configuration/testing, model selection, CRM context construction, chat execution, proposal storage/listing/decision and token-based proposal submission. `proposalApply.ts` validates operations and applies accepted changes.

```mermaid
flowchart TD
  A[Workspace configures AI provider] --> B[Validate credentials / test provider]
  B --> C{Provider test successful?}
  C -->|No| D[Persist test status / show failure]
  C -->|Yes| E[Save provider and model options]
  E --> F[User sends assistant request]
  F --> G[Load scoped CRM context and job context]
  G --> H[Resolve provider/model and limits]
  H --> I[Call model / tools]
  I --> J{Assistant returns proposal?}
  J -->|No| K[Return conversational answer]
  J -->|Yes| L[Persist proposal]
  L --> M[User reviews proposal]
  M --> N{Approve / reject}
  N -->|Reject| O[Record decision]
  N -->|Approve| P[Validate target and proposed operations]
  P --> Q{All operations valid and authorized?}
  Q -->|No| R[Record apply error; do not partially apply]
  Q -->|Yes| S[Apply scoped changes]
  S --> T[Return result and audit]
```

### Critical boundary

An assistant proposal is an internal AI-generated change suggestion. A future CommercialProposal is a client-facing offer with pricing, validity, revisions and acceptance state. They must remain different domains. Any conversion between them must be explicit, user-approved and validated.

## 7. Data extraction jobs workflow

The jobs module plans work items from companies, creates an extraction job, lists/loads jobs, runs job steps and supports stopping a job.

```mermaid
flowchart TD
  A[User selects companies / criteria] --> B[Plan bounded work items]
  B --> C[Apply per-domain caps]
  C --> D[Create extraction job]
  D --> E[Persist job and planned items]
  E --> F[Run next job step]
  F --> G[Fetch / extract / normalize data]
  G --> H{Step successful?}
  H -->|No| I[Record failure and step state]
  H -->|Yes| J[Persist extracted result]
  I --> K{Job stopped or terminal?}
  J --> K
  K -->|No| F
  K -->|Yes| L[Expose final job status and results]
  A --> M[User may stop job]
  M --> K
```

**Review focus:** verify the exact step status machine, retry eligibility, worker/cron trigger, provider limits and cancellation semantics from job tests and runtime dispatch before treating this as a final state-machine specification.

## 8. Campaign planning and outbound communication workflow

Campaigns have campaign, step, target and send records; email suppression and domain state are represented in migration `0007`. Migration `0008` adds communication events and an outbox. The campaign module supports ICP profiles, campaign save/list/detail, approval and source listing. The communications module supports ingest, queue pull, result recording, manual logging and timeline reads.

```mermaid
flowchart TD
  A[Define ICP profile] --> B[Read campaign signals / offer sources]
  B --> C[Create campaign]
  C --> D[Define ordered campaign steps]
  D --> E[Select company and optional contact targets]
  E --> F[Validate active same-workspace company and contact integrity]
  F --> G[Suppression policy check — required, not verified in save/approve handler]
  G --> H[Submit campaign for approval]
  H --> I{Approved?}
  I -->|No| J[Keep campaign unapproved]
  I -->|Yes| K[Campaign status becomes approved]
  K --> L[Campaign and contact timeline]
```

Campaign approval is a status transition; `approveCampaign` does not create an outbox row. The producer that creates campaign send/outbox rows is not established by this handler and remains an open trace requirement.

### Communications outbox delivery (separate flow)

```mermaid
flowchart TD
  A[Outbox row already queued by a producer — producer not yet verified] --> B[Queue consumer requests work]
  B --> C[Pull eligible queue records]
  C --> D[Deliver externally]
  D --> E[Record provider result]
  E --> F[Update outbox / send state]
  F --> G[Communication timeline]
```

### Communications ingestion and queue workflow

```mermaid
flowchart TD
  A[External event or manual log] --> B[Validate normalized comms record]
  B --> C{Valid and authorized?}
  C -->|No| X[Reject / do not persist]
  C -->|Yes| D[Ingest event]
  D --> E[Persist communication history]
  F[Queue consumer requests work] --> G[Pull eligible queue records]
  G --> H[Deliver externally]
  H --> I[Record result]
  I --> J[Update outbox / send state]
  J --> K[Timeline reflects inbound and outbound]
```

### Required safety invariants

- Suppression/opt-out checks must happen before sending, not only when creating a campaign.
- Retries must be idempotent and bounded; duplicate delivery must be prevented using stable send identity.
- Provider acceptance is not proof of recipient delivery.
- Keep inbound and outbound direction explicit.
- Preserve provider response metadata without leaking secrets or personal data into logs.
- Respect user consent, applicable provider rules, time zones and quiet hours.

## 9. Social content planning, approval and publishing workflow

The social module supports calendar/post creation, generation, editing, approval/rejection and scheduling. The publisher loads a publishable post, validates requirements, sends it and records the outcome. A cron handler supports due-post processing across workspaces.

```mermaid
flowchart TD
  A[Create social calendar] --> B[Generate or draft content]
  B --> C[Edit post and media]
  C --> D[Validate channel-specific requirements]
  D --> E[Submit for approval]
  E --> F{Approved?}
  F -->|No| G[Reject / return for edits]
  F -->|Yes| H[Schedule with timezone]
  H --> I[Due selector: scheduled and due only]
  I --> J[Reload current post]
  J --> K[Recheck status and scheduled_at]
  K --> L[Atomic scheduled-to-publishing claim]
  L --> M[Validate account, media and channel rules]
  M --> N[Publish through platform adapter]
  N --> O{Platform response}
  O -->|Success| P[Persist published state and remote ID]
  O -->|Failure| Q[Persist failed state and error]
  P --> R[Calendar / reporting / audit]
  Q --> R
```

### Operational concerns

- Schedule timestamps must be interpreted using the selected timezone; do not store a local wall-clock time as if it were UTC.
- Approval must apply to the exact content/media version that will be published. Edits after approval should invalidate or require renewed approval.
- A failed post is not selected by the scheduled cron query and is not directly eligible for manual publish; it must be explicitly re-approved/rescheduled under the current lifecycle. Automatic retry is not implemented.
- PR #120 introduces a row-version-bound atomic claim and blocks edit/approve/reject/reschedule while a post is in `publishing`; ambiguous process interruption still requires provider reconciliation before retry.
- OAuth token refresh, revoked permissions, account disconnection and platform rate limits need explicit failure handling.
- Data deletion webhooks and provider compliance flows are separate from ordinary post publishing.

## 10. Channel calendar feeds and availability synchronization

The channel-feed module supports Booking, Airbnb, Expedia and other calendar feeds. It parses ICS, computes occupied nights, reconciles dates and synchronizes feeds. Outbound feeds use tokens; inbound feeds are fetched and parsed. Feed sync has stale detection and retry delay support.

```mermaid
flowchart TD
  A[Workspace configures channel feed] --> B[Validate feed URL / channel]
  B --> C[Store feed configuration and token]
  C --> D[Scheduled or manual sync]
  D --> E[Fetch remote ICS]
  E --> F{Fetch successful?}
  F -->|No| G[Increment failure state / schedule retry]
  F -->|Yes| H[Parse ICS events]
  H --> I[Normalize dates and all-day events]
  I --> J[Compute busy nights]
  J --> K[Reconcile local availability]
  K --> L[Persist sync result / last synced]
  L --> M[Expose availability / health]
  N[External channel requests outbound ICS] --> O[Validate feed token]
  O --> P[Generate ICS from local busy nights]
  P --> Q[Return calendar feed]
```

### Safety and correctness

- An outbound feed token is a credential: rotate/revoke it safely and never log its full value.
- Feed fetches are untrusted network input; apply URL validation and SSRF protections.
- Date-only all-day events and timezone-bearing timestamps must be handled separately.
- Reconciliation must not accidentally free dates when a remote feed fetch fails or returns malformed content.
- Stale feeds and repeated failures must be visible and retryable without creating duplicate records.

## 11. Chatbot inbound, policy, handoff and outbound workflow

The repository contains chatbot runtime, transport, inbound persistence, channel policy, FAQ matching and dispatch modules. Channel policy defines a 24-hour window, a human-active window and handoff rules. Inbound and outbound events are persisted through transactional helpers.

```mermaid
flowchart TD
  A[Meta / Telegram webhook] --> B[Verify webhook authenticity and parse event]
  B --> C[Resolve workspace and connected bot/account]
  C --> D[Persist inbound message idempotently]
  D --> E[Load conversation state and FAQ]
  E --> F{Policy / handoff required?}
  F -->|Yes| G[Assign or hand conversation to team]
  F -->|No| H[Match FAQ / determine reply]
  H --> I[Validate reply claims and channel window]
  I --> J{Free-form allowed?}
  J -->|No| K[Use approved template or request human]
  J -->|Yes| L[Prepare reply]
  K --> M[Queue outbound message]
  L --> M
  M --> N[Dispatch through channel transport]
  N --> O{Provider accepted?}
  O -->|Yes| P[Record outbound event]
  O -->|No| Q[Record failure and retry/review]
  G --> R[Human agent handles conversation]
  P --> S[Conversation timeline]
  Q --> S
  R --> S
```

### Policy requirements

- Enforce provider webhook signature/verification before accepting inbound events.
- Deduplicate provider message IDs.
- Enforce the 24-hour reply window and approved-template rules where required by the channel.
- Apply human handoff for configured risk or confidence conditions.
- Keep a human-owned conversation from being silently re-automated.
- Do not make unsupported claims in generated replies.
- Outbound dispatch must be idempotent and persist status before/after the provider call with recoverable state.

## 12. Website pricing and add-on configuration workflow

The website-pricing module exposes a public read path and a privileged admin path with access, read and history actions. Saving a pricing revision updates the same `website_pricing_plans` rows read by the public endpoint, so the latest saved revision becomes public immediately; there is no separate approval state in this path. Website add-ons are a separate module and should be mapped with the pricing configuration, not conflated with commercial proposals.

```mermaid
flowchart TD
  A[Public website pricing request] --> B[Read published pricing]
  B --> C[Return public-safe configuration]
  D[Admin opens pricing editor] --> E[Check admin permission / token scope]
  E --> F{Authorized?}
  F -->|No| X[403 response]
  F -->|Yes| G[Read current pricing and history]
  G --> H[Edit pricing / add-ons]
  H --> I[Validate configuration]
  I --> J[Persist new revision]
  J --> K[Audit history]
  K --> L[Public endpoint reads the saved revision immediately]
```

**Boundary:** the website quote/proposal builder is a product-pricing tool in the existing website feature. It is not automatically the future universal CommercialProposal aggregate.

## 13. Work matching workflow

The work-matching module manages skills, work posts and a workspace profile. It exposes overview, post add/status/remove and profile save operations.

```mermaid
flowchart TD
  A[Workspace configures skills] --> B[Normalize and validate skills]
  B --> C[Save workspace matching profile]
  D[Create work post] --> E[Validate required fields / skills]
  E --> F[Persist post]
  F --> G[Update post status]
  G --> H[Matching overview]
  C --> H
  H --> I[Review matching candidates / work]
  I --> J[Update status or remove post]
```

## 14. Authentication, provider connections and webhooks

The repository has Firebase token-auth modules, social OAuth, Meta webhooks, Resend webhooks and Telegram webhook handling in the Express runtime. These are distinct trust boundaries.

```mermaid
flowchart TD
  A[Browser login] --> B[Firebase identity token]
  B --> C[Server verifies token]
  C --> D[Resolve workspace user]
  D --> E[Authorize requested action]
  F[OAuth connect request] --> G[Validate state and callback]
  G --> H[Exchange code / store provider credential securely]
  I[External webhook] --> J[Verify signature or provider proof]
  J --> K[Validate event schema]
  K --> L[Deduplicate event]
  L --> M[Resolve tenant integration]
  M --> N[Execute domain handler]
  N --> O[Persist result / audit]
```

**Important:** do not assume every webhook uses the same signature mechanism. Verify each provider's implementation and tests independently. OAuth state, token encryption, webhook signature, event deduplication and tenant resolution require separate checks.

## 15. CI and release validation workflow

The CI workflow is configured to install dependencies, typecheck client and server, lint Firebase rules, apply migrations against PostgreSQL, run tests, check style and build. E2E has a separate workflow.

```mermaid
flowchart TD
  A[Push / pull request] --> B[Install dependencies]
  B --> C[Client typecheck]
  C --> D[Server typecheck]
  D --> E[Firebase rules lint]
  E --> F[Start disposable PostgreSQL]
  F --> G[Apply migration chain]
  G --> H[Unit and integration tests]
  H --> I[Style / lint checks]
  I --> J[Production build]
  J --> K{All required checks pass?}
  K -->|No| L[Block merge and fix failure]
  K -->|Yes| M[Review PR and approve merge]
  M --> N[Deploy through configured release pipeline]
  N --> O[Health / readiness verification]
```

**Validation note:** this is the workflow defined by repository CI configuration. The exact status of a particular run must be read from GitHub Actions; a queued or in-progress run is not a pass.

## 16. Proposed Universal Business Lifecycle (target state)

This is the business lifecycle requested for the platform. It is not yet implemented as a single workflow in the current schema.

```mermaid
flowchart TD
  A[Idea captured] --> B[Initial triage]
  B --> C{Worth investigating?}
  C -->|No| D[Rejected / parked with reason]
  C -->|Yes| E[Create research project]
  E --> F[Collect market and client evidence]
  F --> G[Validate needs and pains]
  G --> H{Problem validated?}
  H -->|No| I[Refine hypothesis / collect more evidence]
  I --> F
  H -->|Yes| J[Design candidate solutions]
  J --> K[Evaluate feasibility, impact and cost]
  K --> L{Solution approved?}
  L -->|No| J
  L -->|Yes| M[Create or qualify sales opportunity]
  M --> N[Prepare versioned commercial proposal]
  N --> O[Internal approval]
  O --> P{Client accepts?}
  P -->|No| Q[Revise, negotiate or close-lost]
  Q --> N
  P -->|Yes| R[Delivery / onboarding]
  R --> S[Client engagement and success]
  S --> T[Renewal, expansion or feedback]
  T --> U[New ideas and continuous improvement]
```

### Domain semantics

- Idea: a hypothesis or opportunity for investigation, not a sales Opportunity.
- ResearchProject: an organizing container for research tasks, sources, observations and conclusions; it does not replace evidence, needs, pains or findings.
- MarketNeed / MarketPain: reusable problem intelligence.
- Solution: a proposed response to a validated problem.
- Opportunity: a commercial pursuit in the existing sales pipeline.
- CommercialProposal: a client-facing, versioned offer with approvals and acceptance.
- Client success: reuse Company, Contact, Activity and Communications where sufficient; create support/case entities only if the gap is demonstrated.

## 17. Proposed reusable workflow-definition and runtime engine

The workflow engine is a platform capability that executes versioned workflows. It is not a synonym for any domain's status column.

```mermaid
flowchart TD
  A[Workflow designer creates template] --> B[Define stages and transitions]
  B --> C[Configure guards, assignments and approvals]
  C --> D[Validate template]
  D --> E[Publish immutable version]
  E --> F[Create workflow instance]
  F --> G[Pin exact template version]
  G --> H[Create initial stage run]
  H --> I[User or automation requests transition]
  I --> J[Authenticate and authorize actor]
  J --> K[Validate current state, guard and required inputs]
  K --> L{Transition allowed?}
  L -->|No| M[Return conflict / validation error]
  L -->|Yes| N[Transactional state change + concurrency guard]
  N --> O[Persist stage run and workflow event]
  O --> P[Dispatch notifications / automation via outbox]
  P --> Q[Next stage / approval / completion]
```

### Proposed core entities

- WorkflowTemplate: stable identity and ownership.
- WorkflowTemplateVersion: immutable published definition.
- WorkflowStageDefinition: stage metadata within a version.
- WorkflowTransitionRule: allowed edges, guards and required inputs.
- WorkflowInstance: execution against a pinned version.
- WorkflowStageRun: actual entry/exit and assigned work.
- WorkflowAssignment: actor/team responsibility.
- WorkflowApproval: explicit approval decision.
- WorkflowEvent: append-oriented lifecycle event history.

### Runtime invariants

1. Published versions are immutable.
2. An active instance remains pinned to the version with which it started.
3. Per-instance customization is explicit, validated and auditable.
4. Every transition is authorized on the server and workspace-scoped.
5. State mutation and event creation occur in one transaction.
6. Concurrency is guarded; duplicate requests are idempotent.
7. Notifications and external side effects use an outbox/retry pattern.
8. Domain status and workflow execution status remain separate.

## 18. Phase 0 completion checklist and next implementation gate

### Completed as documentation baseline

- [x] Initial current-state architecture assessment.
- [x] Initial domain ownership matrix.
- [x] Initial conflict/duplication register.
- [x] Initial logical target ERD.
- [x] Initial API/service boundary map.
- [x] Migration safety strategy.
- [x] Repository-wide workflow catalogue and diagrams.

### Still required before Phase 1 schema work

- [ ] Extract every migration's tables, columns, keys, indexes, checks, triggers and destructive down behavior.
- [ ] Trace every DB action to exact handler, auth guard, service caller, route and tests.
- [ ] Complete endpoint-by-endpoint workspace and role authorization matrix.
- [ ] Verify each webhook signature, OAuth state, provider token storage and event deduplication path.
- [ ] Verify job, campaign, social publishing, chatbot and channel-feed state machines against integration tests.
- [ ] Run CI-equivalent commands and record exact output; verify the live GitHub Actions run.
- [ ] Generate a current-state ERD from actual FK definitions, separate from the proposed ERD.
- [ ] Review all conflicts and classify each as keep, reuse, extend, adapt, deprecate or remove with evidence.
- [ ] Approve Phase 0 findings before any product migration.

### Implementation order after Gate 0 approval

1. Idea domain.
2. Workflow template/version model.
3. Workflow runtime and audit/event semantics.
4. ResearchProject and evidence integration.
5. Problem validation and Solution.
6. CommercialProposal and Opportunity integration.
7. Client success and automation.
8. Analytics, security hardening and operational readiness.

No deletion, table rename, destructive migration or behavior change is authorized by this document.


## 19. Social account connection, OAuth and inbound engagement

Social account connection is separate from content publishing. The repository exposes account save/connect/disconnect and OAuth start/complete actions. It also supports reply synchronization, drafting, saving, sending and ignoring replies.

```mermaid
flowchart TD
  A[Admin chooses social platform] --> B[Start OAuth]
  B --> C[Sign state payload with expiry]
  C --> D[Redirect to provider consent with signed state]
  D --> E[Provider redirects with code and state]
  E --> F[Verify state signature and age — no stored one-time state record]
  F --> G[Exchange code for provider credentials]
  F -.-> Z[Persisted one-time state consumption — proposed, not implemented]
  G --> H[Persist encrypted credential and account identity]
  H --> I[Account becomes available to calendar]
  I --> J[Sync inbox replies]
  J --> K[Store remote reply and conversation context]
  K --> L[Draft response]
  L --> M[Human reviews and saves]
  M --> N{Send or ignore?}
  N -->|Send| O[Validate permissions and channel policy]
  O --> P[Provider send]
  P --> Q[Persist result]
  N -->|Ignore| R[Persist ignored state]
```

**Current implementation:** OAuth state is signed and expiry-checked in the callback; the inspected flow does not persist or consume a one-time state record. **Required hardening:** bind state to the initiating actor/workspace and add one-time consumption. Credentials must be stored server-side and never returned to the browser; disconnected/revoked accounts must stop publishing; sending replies must enforce platform policy and duplicate prevention.

## 20. Assistant skills and evaluation workflow

The assistant includes a skill registry and evaluation actions in addition to normal chat. Skills can be listed, read, saved, enabled, deleted and imported. Evaluation is started, stepped and queried through separate actions.

```mermaid
flowchart TD
  A[Admin creates or imports skill] --> B[Validate schema and allowed tools]
  B --> C[Save skill definition]
  C --> D[Enable or disable skill]
  E[Assistant request arrives] --> F[Resolve enabled skills]
  F --> G[Apply token and tool budgets]
  G --> H[Execute allowed skill/tool]
  H --> I[Return result to assistant]
  J[Admin starts evaluation] --> K[Load evaluation cases]
  K --> L[Run evaluation step]
  L --> M[Record score and outcome]
  M --> N[Evaluation history / review]
```

**Controls:** a skill is configuration, not trusted executable code. Validate imported content, enforce tool allow-lists and budgets, prevent prompt injection from external content from expanding privileges, and ensure evaluation data does not leak client-specific CRM information across workspaces.

## 21. API token lifecycle and external integration workflow

```mermaid
flowchart TD
  A[Signed-in workspace admin] --> B[Request token creation]
  B --> C[Choose fixed scopes]
  C --> D[Generate high-entropy secret]
  D --> E[Persist hash, workspace and scopes]
  E --> F[Show raw token once]
  F --> G[External integration stores secret securely]
  G --> H[Calls supported API action]
  H --> I[Hash lookup and scope check]
  I --> J[Workspace-scoped operation]
  K[Admin revokes token] --> L[Set revoked_at]
  L --> M[Next request fails token lookup]
```

**Controls:** the raw token should be displayed once only; store only a cryptographic hash; keep scopes narrow; record last-used time; rotate by issuing a replacement and then revoking the old token; never let an API token approve/apply its own assistant proposal or manage its own credentials.

## 22. Endpoint-to-diagram traceability

The action names and trust-boundary exceptions are catalogued in [API Action Catalogue and Authorization Boundaries](api-action-catalogue-and-authorization.md). Use that document as the companion to these business-flow diagrams. For each diagram, the next audit pass must annotate exact source files, line ranges, action names, persisted tables, permission checks, provider integrations and test names. Do not mark a flow fully audited until each of those links is present.

## Seven-app route and service inventory — 2026-12-29

Snapshot `dc6cd042a976f884aa235c4672c76468962dafa8`. Route files and literal business-action calls are listed below. Indirect calls, dynamic action names, and screen-to-handler execution still need separate verification. This inventory does not prove that a journey passes.

### venture-studio

- `apps/venture-studio/app/(app)/ideas/[id]/page.tsx`
- `apps/venture-studio/app/(app)/ideas/page.tsx`
- `apps/venture-studio/app/(app)/opportunity-discovery/page.tsx`
- `apps/venture-studio/app/(app)/page.tsx`
- `apps/venture-studio/app/(app)/venture-studio/page.tsx`
- `apps/venture-studio/app/login/page.tsx`
- `apps/venture-studio/app/reset-password/page.tsx`

Service calls

- `apps/venture-studio/features/ideas/ideaService.ts` — `research-projects-page`, `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-evaluate`, `idea-convert`

### market-research

- `apps/market-research/app/(app)/competitors/[id]/page.tsx`
- `apps/market-research/app/(app)/competitors/compare/page.tsx`
- `apps/market-research/app/(app)/competitors/import/page.tsx`
- `apps/market-research/app/(app)/competitors/insights/page.tsx`
- `apps/market-research/app/(app)/competitors/intelligence/page.tsx`
- `apps/market-research/app/(app)/competitors/overview/page.tsx`
- `apps/market-research/app/(app)/competitors/page.tsx`
- `apps/market-research/app/(app)/competitors/settings/page.tsx`
- `apps/market-research/app/(app)/evidence/page.tsx`
- `apps/market-research/app/(app)/research/[id]/page.tsx`
- `apps/market-research/app/(app)/research/[id]/report/page.tsx`
- `apps/market-research/app/(app)/research/page.tsx`
- `apps/market-research/app/(app)/systems/page.tsx`
- `apps/market-research/app/login/page.tsx`
- `apps/market-research/app/page.tsx`
- `apps/market-research/app/reset-password/page.tsx`

Service calls

- `apps/market-research/features/competitors/auditService.ts` — no direct business-action literal identified
- `apps/market-research/features/competitors/competitorImportService.ts` — no direct business-action literal identified
- `apps/market-research/features/competitors/competitorService.ts` — `competitor-overview`, `competitor-compare`, `market-insights`, `competitor-markets-set`
- `apps/market-research/features/evidence/evidenceService.ts` — `evidence-source-save`, `evidence-link-save`, `evidence-link-delete`, `page-changes`, `page-change-review`
- `apps/market-research/features/research/researchService.ts` — `research-brief`, `web-search-results`, `web-search-run`, `web-search-decide`, `research-projects-page`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-item-save`, `research-finding-save`, `research-validation-save`, `ideas-page`
- `apps/market-research/features/systems/systemsService.ts` — `market-systems-map`, `pain-idea`, `prospects-coverage`

### solution-studio

- `apps/solution-studio/app/(app)/briefs/page.tsx`
- `apps/solution-studio/app/(app)/page.tsx`
- `apps/solution-studio/app/(app)/solution-studio/page.tsx`
- `apps/solution-studio/app/(app)/solutions/[id]/page.tsx`
- `apps/solution-studio/app/(app)/solutions/page.tsx`
- `apps/solution-studio/app/(app)/templates/page.tsx`
- `apps/solution-studio/app/login/page.tsx`
- `apps/solution-studio/app/reset-password/page.tsx`

Service calls

- `apps/solution-studio/features/solutions/solutionService.ts` — `solution-briefs-page`, `solution-brief-save`, `market-systems-map`, `solution-requirement-save`, `solution-requirement-update`, `solution-requirement-delete`, `solution-risk-update`, `solution-risk-delete`, `solution-risk-save`
- `apps/solution-studio/features/workflow/workflowService.ts` — `workflow-template-list`
- `apps/solution-studio/features/workspace/workspaceService.ts` — no direct business-action literal identified

### commercial-hub

- `apps/commercial-hub/app/(app)/commercial-hub/page.tsx`
- `apps/commercial-hub/app/(app)/market-pricing/page.tsx`
- `apps/commercial-hub/app/(app)/page.tsx`
- `apps/commercial-hub/app/(app)/proposals/page.tsx`
- `apps/commercial-hub/app/(app)/websites/page.tsx`
- `apps/commercial-hub/app/(app)/websites/pricing/page.tsx`
- `apps/commercial-hub/app/login/page.tsx`
- `apps/commercial-hub/app/offer/page.tsx`
- `apps/commercial-hub/app/proposals/[id]/print/page.tsx`
- `apps/commercial-hub/app/reset-password/page.tsx`

Service calls

- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`
- `apps/commercial-hub/features/proposals/proposalService.ts` — `company-card`, `company-pains-get`, `commercial-proposals`, `commercial-proposal-get`, `commercial-proposal-save`, `commercial-proposal-issue`, `commercial-proposal-decide`, `commercial-proposal-revise`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-templates`, `commercial-template-save`, `commercial-template-delete`

### crm-sales

- `apps/crm-sales/app/(app)/activities/page.tsx`
- `apps/crm-sales/app/(app)/companies/[id]/page.tsx`
- `apps/crm-sales/app/(app)/companies/page.tsx`
- `apps/crm-sales/app/(app)/contacts/page.tsx`
- `apps/crm-sales/app/(app)/follow-ups/page.tsx`
- `apps/crm-sales/app/(app)/opportunities/page.tsx`
- `apps/crm-sales/app/(app)/page.tsx`
- `apps/crm-sales/app/(app)/prospects/page.tsx`
- `apps/crm-sales/app/(app)/style/page.tsx`
- `apps/crm-sales/app/data-deletion/confirmed/page.tsx`
- `apps/crm-sales/app/data-deletion/page.tsx`
- `apps/crm-sales/app/login/page.tsx`
- `apps/crm-sales/app/privacy-policy/page.tsx`
- `apps/crm-sales/app/reset-password/page.tsx`
- `apps/crm-sales/app/terms/page.tsx`

Service calls

- `apps/crm-sales/features/activities/followupService.ts` — `followups-list`, `followup-restart`
- `apps/crm-sales/features/crm/auditService.ts` — no direct business-action literal identified
- `apps/crm-sales/features/crm/commsService.ts` — `comms-timeline`, `comms-log`
- `apps/crm-sales/features/crm/crmService.ts` — `reference-data`, `dashboard`
- `apps/crm-sales/features/crm/websiteBuilderService.ts` — no direct business-action literal identified
- `apps/crm-sales/features/crm/workspaceService.ts` — no direct business-action literal identified
- `apps/crm-sales/features/prospects/prospectService.ts` — `prospects-overview`, `prospects-coverage`, `prospects-list`, `prospect-stage`

### delivery-success

- `apps/delivery-success/app/(app)/delivery-success/page.tsx`
- `apps/delivery-success/app/(app)/page.tsx`
- `apps/delivery-success/app/(app)/projects/page.tsx`
- `apps/delivery-success/app/login/page.tsx`
- `apps/delivery-success/app/reset-password/page.tsx`

Service calls

- `apps/delivery-success/features/projects/projectDocumentService.ts` — `attachment-upload`
- `apps/delivery-success/features/projects/projectService.ts` — `delivery-projects-page`, `delivery-project-save`, `delivery-milestone-save`, `delivery-deliverable-save`, `delivery-checklist-page`, `delivery-onboarding-start`, `delivery-checklist-save`
- `apps/delivery-success/features/workspace/workspaceService.ts` — no direct business-action literal identified

### growth-operations

- `apps/growth-operations/app/(app)/assistant/page.tsx`
- `apps/growth-operations/app/(app)/campaigns/page.tsx`
- `apps/growth-operations/app/(app)/channels/page.tsx`
- `apps/growth-operations/app/(app)/growth-operations/page.tsx`
- `apps/growth-operations/app/(app)/imports/page.tsx`
- `apps/growth-operations/app/(app)/jobs/page.tsx`
- `apps/growth-operations/app/(app)/matching/page.tsx`
- `apps/growth-operations/app/(app)/page.tsx`
- `apps/growth-operations/app/(app)/reports/page.tsx`
- `apps/growth-operations/app/(app)/settings/page.tsx`
- `apps/growth-operations/app/(app)/social/page.tsx`
- `apps/growth-operations/app/(app)/workflows/page.tsx`
- `apps/growth-operations/app/reset-password/page.tsx`
- `apps/growth-operations/app/sign-in/page.tsx`

Service calls

- `apps/growth-operations/features/campaigns/campaignService.ts` — `campaign-signals`, `icp-profiles`, `icp-profile-save`, `campaign-save`, `campaign-approve`, `offer-sources`, `campaigns`, `campaign-get`
- `apps/growth-operations/features/channels/channelService.ts` — `channel-feeds`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync`
- `apps/growth-operations/features/crm/assistantService.ts` — `assistant-models`, `assistant-settings`, `assistant-settings-update`, `assistant-chat`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-skills`, `assistant-skill-get`, `assistant-skill-save`, `assistant-skill-enable`, `assistant-skill-delete`, `assistant-skill-import`, `assistant-eval-start`, `assistant-eval-step`, `assistant-eval-history`
- `apps/growth-operations/features/crm/auditService.ts` — no direct business-action literal identified
- `apps/growth-operations/features/crm/crmService.ts` — `reference-data`
- `apps/growth-operations/features/crm/seedService.ts` — no direct business-action literal identified
- `apps/growth-operations/features/imports/importService.ts` — no direct business-action literal identified
- `apps/growth-operations/features/jobs/jobsService.ts` — `jobs`, `job-get`, `job-create`, `job-step`, `job-stop`
- `apps/growth-operations/features/matching/workMatchingService.ts` — `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save`
- `apps/growth-operations/features/social/chatbotService.ts` — `chatbot-save`, `chatbot-answer-save`, `chatbot-answer-delete`, `chatbot-test`, `chatbot-thread`, `chatbot-resume`, `chatbot-staff-send`
- `apps/growth-operations/features/social/socialService.ts` — `social-accounts`, `social-account-save`, `social-account-connect`, `social-account-disconnect`, `social-calendars`, `social-calendar-get`, `social-calendar-create`, `social-generate-step`, `social-post-update`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-save`, `social-reply-send`, `social-reply-ignore`, `social-metrics-sync`, `social-ads-sync`, `social-report`
- `apps/growth-operations/features/social/templateService.ts` — `templates-list`, `templates-sync`
- `apps/growth-operations/features/workflows/workflowService.ts` — `workflow-template-list`, `workflow-validation-template`, `workflow-start`, `workflow-instance-get`, `workflow-instance-page`, `workflow-control`

### Business handoff findings

| Journey | Evidence | Status |
|---|---|---|
| Idea to research | `apps/venture-studio/features/ideas/ideaService.ts`, `apps/market-research/features/research/researchService.ts` | Existing actions; end-to-end verification remains required. |
| Research to solution | `api/_lib/research.ts`, `api/_lib/solutions.ts` | No direct brief-to-research-finding relationship established in the inspected handlers. Decide lineage cardinality before adding schema. |
| Solution to proposal | `api/_lib/solutionProvenance.ts` | Existing persisted `produced_proposal_id`; this PR exposes the existing link in Solution Studio. |
| Blueprint to delivery | `api/_lib/solutionBlueprint.ts` | Existing `handoff_project_id`; this PR exposes selection of an existing project. |
| Proposal to opportunity to delivery | `api/_lib/commercialProposals.ts`, `api/_lib/delivery.ts`, `projectDelivers` | The proposal has a company but no explicit opportunity link in the inspected payload. Delivery currently chooses by company and date, which can select another deal's offer. Add an explicit association and a two-opportunity regression before treating the journey as complete. |
| CRM quick add and stage | `apps/crm-sales/features/crm/crmService.ts`, `quickAddCompany`, `transitionOpportunityStage` | Quick add still uses a fixed probability and multiple writers update company stage. Decide company-stage semantics before consolidating. |
| Import undo | `apps/growth-operations/features/imports/importService.ts`, `undoImportBatch` | New rows retain `createdContactId` and undo soft-deletes the contact. Older rows without the ID cannot recover it; created-row edits after import need further investigation. |

The pickers added by this PR show the latest 100 proposals and projects. Search and pagination remain open. The full screen-to-handler-to-table inventory and complete browser journeys remain outstanding.
