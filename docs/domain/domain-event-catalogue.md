# Domain Event Catalogue

- **Purpose:** List the business facts the current system can produce, the state machines behind them, and what a future workflow/automation engine may consume. It is not a claim that an event bus exists.
- **Source baseline:** Repository snapshot verified 2026-12-20 (no `.git`). State vocabularies were read from migrations and handlers.
- **Status:** Current-state facts plus proposed event names. Proposed names do not exist in code.
- **Related:** [Business Rules Catalogue](business-rules-catalogue.md), [Canonical Entity Registry](canonical-entity-registry.md), [Context Map](context-map.md), [Target-State Logical ERD](../architecture/target-state-logical-erd.md).

## 1. What exists today

There is **no durable domain-event log and no event bus**. Business facts exist only as:

| Mechanism | What it records | Limits |
|---|---|---|
| Row state transitions (`status`, `delivery`, `revoked_at`, …) | The current state of an aggregate | The previous state is not kept; no history table |
| `crm.audit_logs` | Actor/change records written by handlers and by the client audit service | Coverage is inconsistent: the generic write path records only delete/soft-delete; specialized handlers decide for themselves |
| `crm.comms_outbox` | Outbound communication work items | Delivery queue for comms, not a general event stream |
| `crm.social_oauth_states` | One-time OAuth state lifecycle | Security mechanism, not a domain event |
| Provider webhooks (`/api/webhooks/*`) | Inbound external events | Integration events, verified per provider; not persisted as domain events |
| `assistant_messages`, `assistant_proposals` | Assistant conversation and proposals | Proposal decisions are state transitions only |

Consequences:

1. An automation engine cannot replay history; it can only react to new transitions.
2. There is no correlation between an audit entry, an outbox row and the aggregate transition that caused them.
3. There is no schema versioning for event payloads.

## 2. State machines (verified vocabularies)

| Aggregate | States (source) | Notes |
|---|---|---|
| Opportunity | `open`, `won`, `lost`, `deferred` (`0000_base_schema.sql:247`, `apps/growth-operations/features/crm/types.ts:4`) | Free text at DB level; soft delete |
| Campaign | `draft`, `approved`, `running`, `paused`, `done` (`0007_campaigns.sql:12-13`) | Approval is conditional on `draft` |
| Campaign target | `queued`, `sent`, `replied`, `bounced`, `suppressed`, `done`, `skipped` (`0007_campaigns.sql:53-54`) | |
| Campaign send | `queued`, `sent`, `delivered`, `bounced`, `complained`, `replied` (`0007_campaigns.sql:69-70`) | |
| Comms outbox | `queued`, `claimed`, `sent`, `failed`, `skipped` (`0008_comms.sql:47-48`) | Claim uses `for update skip locked` |
| Extraction job | `queued`, `running`, `stopped`, `done`, `failed` (`0010_jobs.sql:10-11`) | |
| Job item | `pending`, `running`, `done`, `failed`, `skipped` (`0010_jobs.sql:34-35`) | |
| Assistant proposal | `proposed`, `approved`, `rejected`, `applied`, `failed` (`0002_assistant.sql:62-63`) | Apply is transactional and idempotent |
| Social post | `draft`, `in_review`, `approved`, `scheduled`, `publishing` (transition only), `published`, `failed`, `rejected` (`0011_social.sql:93-94`, `socialPublish.ts`) | `publishing` is the claim state |
| Social calendar | `draft`, `approved`, `archived` (`0011_social.sql:52`) | |
| Social reply | `new`, `drafted`, `approved`, `sent`, `ignored`, `failed` (`0011_social.sql:125-126`) | Send has no claim (P0-F-19) |
| Social account | `pending`, `connected`, `needs_reauth`, `disabled` (`0011_social.sql:23-24`) | |
| WhatsApp template | `pending`, `approved`, `rejected`, `paused` (`0013_channels.sql:114`) | |
| Channel account | `pending`, `connected`, `restricted`, `disabled` (`0013_channels.sql:21-22`) | Onboarding transitions are guarded |
| Chatbot decision delivery | `none`, `pending`, `sent`, `failed`, `uncertain` (`0016_chatbot_service.sql:44`) | Claim before provider call |
| Channel feed | `new`, `ok`, `failed` (`0020_channel_feeds.sql:24`) | Retry backoff in `0024` |
| Work post | `new`, `shortlisted`, `applied`, `dropped` (`0021_work_matching.sql:27`) | |
| Social data deletion request | `received`, `completed`, `no_data` (`0012_social_data_deletion.sql:12-13`) | Not workspace-attributed |
| Import batch | `pending`, `processing`, `completed`, `failed`, `cancelled`, `undone` (`apps/growth-operations/features/crm/types.ts:15`) | No DB CHECK; client vocabulary |
| API token | active → `revoked_at` set (`0000_base_schema.sql`) | Revocation is immediate at resolution |
| OAuth state | registered → `consumed_at` or `expires_at` (`0026_social_oauth_states.sql`) | Atomic one-time consume |

## 3. Event catalogue

Type legend: **D** = domain fact (business meaning), **I** = integration event (external system), **A** = audit/operational record. "Proposed name" is design vocabulary for a future engine; only the transitions are verified.

| Proposed name | Type | Aggregate | Trigger (verified) | Persisted evidence | Current consumers | Automation use (proposed) |
|---|---|---|---|---|---|---|
| `CompanyCreated` / `CompanyUpdated` / `CompanySoftDeleted` | D | Company | Generic write (`db.ts:705-1167`) | Row + optional audit | UI refresh | Lead intake follow-up |
| `CompanyFieldsEnriched` | D | Company | Proposal applied (`proposalApply.ts:305-339`) | Company row + `company_field_sources` | None | Enrichment review |
| `OpportunityStageChanged` | D | Opportunity | `prospect-stage` (`prospects.ts:307-346`) and CRM writes | Opportunity row | UI | Follow-up, notifications |
| `OpportunityWon` / `OpportunityLost` | D | Opportunity | Opportunity status write | Opportunity row | Dashboard | Onboarding / win-loss review |
| `ActivityCompleted` | D | Activity | CRM writes | Activity row | UI | Next-step scheduling |
| `CampaignApproved` | D | Campaign | `campaigns.ts:415-416` | Campaign row | None | Target preparation |
| `CampaignPaused` | D | Campaign | Hard bounce/complaint (`comms.ts:312,345`) | Campaign row | None | Notify owner |
| `OutboundQueued` | D | Comms outbox | Producer inserts (producer not verified) | Outbox row | Queue consumer | Delivery |
| `OutboundClaimed` | A | Comms outbox | `comms.ts:203-209` | Outbox row | Worker | Lease/retry |
| `OutboundSent` / `OutboundFailed` | D | Comms outbox | `comms.ts:250-295` | Outbox row | Worker | Result handling |
| `ExtractionJobStarted` / `ExtractionJobCompleted` / `Stopped` | D | Job | `jobs.ts:170-282` | Job and item rows | UI | Progress notification |
| `AssistantProposalCreated` | D | Assistant proposal | `assistant.ts:992-997,1075-1080` | Proposal row | Owner review | Review queue |
| `AssistantProposalDecided` | D | Assistant proposal | `assistant.ts:1096-1101` | Proposal row | None | Notify submitter |
| `AssistantProposalApplied` | D | Assistant proposal | `proposalApply.ts:334-339` | Proposal row + company + provenance | None | Audit/rollback support |
| `SocialPostApproved` | D | Social post | `social.ts:542-548` | Post row | Calendar | Schedule reminder |
| `SocialPostRejected` | D | Social post | `social.ts:568-569` | Post row | Calendar | Author notification |
| `SocialPostScheduled` | D | Social post | `social.ts:602-607` | Post row | Publisher | Publish queue |
| `SocialPostPublishClaimed` | A | Social post | `socialPublish.ts:184-191` | Post row (`publishing`, `xmin`) | Publisher | Concurrency control |
| `SocialPostPublished` / `SocialPostFailed` | D | Social post | `socialPublish.ts:255-268` | Post row + external id/error | Reporting | Retry/reconcile policy |
| `SocialReplyReceived` | I→D | Social reply | Inbound sync (`socialInbox.ts:135-213`) | Reply row | Inbox | Triage/assignment |
| `SocialReplySent` | D | Social reply | `socialInbox.ts:365-370` | Reply row | Inbox | Follow-up |
| `ChannelMessageReceived` | I→D | Channel message | Webhook (`channelInbound.ts:11-57`) | Message/conversation rows | Chatbot | Handoff |
| `ConversationHandedOff` | D | Channel conversation | `chatbotRuntime.ts:42-54` | Handoff row | Operator | Escalation |
| `ChatbotReplyDispatched` / `Failed` / `Uncertain` | D | Chatbot decision | `chatbotRuntime.ts:117-153` | Decision delivery state | None | Reconciliation |
| `ChannelFeedSynced` / `ChannelFeedFailed` | D | Channel feed | `channelFeeds.ts:401,443` | Feed row + nights | Screen | Alert on repeated failure |
| `OAuthStateConsumed` | A | OAuth state | `socialAccounts.ts:355-362` | State row | None | Security audit |
| `ApiTokenRevoked` | A | API token | `assistant.ts:1162-1175` | Token row | None | Security audit |
| `MetaDataDeletionRequested` | I | Data deletion request | `api/social/data-deletion.ts:60-65` | Request row | None | Manual fulfilment |
| `ResendDeliveryEvent` | I | Email | `webhooks.ts:127-141` | Logged only (not persisted) | None | Bounce handling |

## 4. Event contract rules for a future engine

1. **Identity:** every event carries `event_id`, `event_name`, `schema_version`, `workspace_id`, `aggregate_type`, `aggregate_id`, `occurred_at`, `actor` and `correlation_id`.
2. **Immutability:** an event is append-only; correcting business state produces a new event, never an edit.
3. **Transactional emission:** the aggregate transition and its event (or outbox row) commit in one transaction.
4. **Idempotency:** consumers deduplicate on `event_id`; producers use a stable business key for retries.
5. **No workflow status in domain events:** `WorkflowInstance` execution state is separate from Idea/Research/Opportunity/Client state.
6. **Payload snapshots are minimal:** store the fields consumers need plus a reference to the aggregate; do not duplicate whole records.
7. **Ordering:** per aggregate, events are ordered by a monotonic sequence; cross-aggregate order is not guaranteed.
8. **Retention:** events follow the data-retention policy for their aggregate; PII is minimized.

## 5. Gaps

- No event store, outbox for domain events, or replay.
- Audit coverage is handler-dependent (see §1).
- Several transitions have no concurrency guard (P0-F-19, P0-F-20) so the fact itself can be duplicated.
- Integration events from providers are not persisted as domain facts (Resend logs only).
- The import-batch vocabulary is client-only and has no DB constraint.
