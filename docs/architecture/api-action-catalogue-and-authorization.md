# API Action Catalogue and Authorization Boundaries

**Source baseline:** Repository snapshot verified 2026-12-20. The snapshot has no `.git` metadata in this environment, so a commit hash cannot be cited; source files are the evidence.  
**Primary sources:** `api/db/[action].ts`, `api/_lib/db.ts`, `api/_lib/dbActions.ts`, `api/_lib/tokenAuth.ts`.  
**Status:** Action catalogue grouped by actual dispatcher cases, with the complete action-to-handler map in §2.1. This is not yet a completed role/permission matrix; each domain-specific handler still needs its own authorization branch and negative tests recorded.

## 1. Request dispatcher

All `/api/db/<action>` requests are served by the shared Vercel function `api/db/[action].ts`. Except for the public GET pricing route, the adapter requires POST, reads JSON and delegates to `handleDbAction`. The action allow-list in `dbActions.ts` is checked against the dispatcher by tests; `db.ts` remains the execution source of truth.

```mermaid
flowchart TD
  A[HTTP request /api/db/action] --> B[Extract action]
  B --> C{Public website pricing GET?}
  C -->|Yes| D[Read public-safe pricing and add-ons]
  C -->|No| E{POST?}
  E -->|No| F[405]
  E -->|Yes| G[Read JSON body]
  G --> H[handleDbAction]
  H --> I{Bearer aqc_ token?}
  I -->|Yes| J[Hash and resolve token]
  J --> K[Check action allow-list and scope]
  K -->|Denied| L[401 or 403]
  K -->|Allowed| M[Workspace identity from token]
  I -->|No| N[Verify Firebase ID token]
  N --> O{Authenticated?}
  O -->|No| P[401]
  O -->|Yes| Q[Resolve AuthUser]
  M --> R[Dispatch action]
  Q --> R
  R --> S[Domain handler / scoped DB operation]
  S --> T[Normalize result or safe error]
  T --> U[JSON response]
```

## 2. Actual dispatcher action groups

The following groups reflect the action names present in `DB_ACTIONS` and the corresponding cases in `handleDbAction`.

| Bounded context | Action names | Handler boundary |
|---|---|---|
| Public website pricing | `website-pricing-public` | Public GET handler; no admin history |
| Website pricing and add-ons | `website-addons-admin`, `website-addons-save`, `website-addons-history`, `website-pricing-access`, `website-pricing-admin`, `website-pricing-save`, `website-pricing-history` | Pricing/add-on admin modules; permission/token context passed explicitly |
| Chatbot administration | `chatbot-list`, `chatbot-whatsapp-connect`, `chatbot-telegram-connect`, `chatbot-meta-link`, `chatbot-save`, `chatbot-details`, `chatbot-answer-save`, `chatbot-answer-delete`, `chatbot-test`, `chatbot-thread`, `chatbot-resume`, `chatbot-staff-send` | Chatbot action dispatcher; API tokens explicitly refused |
| Generic CRM data | `query`, `contacts-page`, `companies-page`, `get`, `count`, `write`, `board`, `dashboard`, `global-search`, `notifications` | Shared DB query/write functions |
| Competitor intelligence | `competitor-overview`, `competitors-page`, `competitor-detail`, `competitor-capability-coverage`, `competitor-compare`, `market-insights` | Competitor query handlers |
| Assistant providers/settings/chat | `assistant-models`, `assistant-settings`, `assistant-provider-test`, `assistant-provider-save`, `assistant-provider-options`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-retest`, `assistant-provider-probe`, `assistant-settings-update`, `assistant-chat` | Assistant module |
| Assistant proposals | `assistant-propose`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-proposal-apply` | Token submission and signed-in review/apply paths; token cannot apply |
| Communications | `comms-ingest`, `comms-queue`, `comms-results`, `comms-timeline`, `comms-monitor`, `comms-log` | Communication event/outbox module |
| Campaigns and ICP | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaigns`, `campaign-get`, `campaign-approve`, `offer-sources` | Campaign module |
| Message templates | `templates-list`, `templates-sync` | WhatsApp provider template sync/read module |
| Prospect qualification | `prospects-overview`, `prospects-coverage`, `prospects-list`, `prospect-stage`, `company-card`, `record-card`, `followups-list`, `followup-restart` | Prospect qualification module |
| Channel calendar feeds | `channel-feeds`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync` | Channel feed module |
| Work matching | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` | Work matching module |
| Extraction jobs | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` | Job module |
| Assistant enrichment and skills | `assistant-enrich-company`, `assistant-skills`, `assistant-skill-get`, `assistant-skill-save`, `assistant-skill-enable`, `assistant-skill-delete`, `assistant-skill-import`, `assistant-eval-start`, `assistant-eval-step`, `assistant-eval-history` | Enrichment, skill registry and evaluation modules |
| API token lifecycle | `api-tokens`, `api-token-mint`, `api-token-revoke` | Token management module; token itself cannot mint or revoke tokens |
| Social accounts and OAuth | `social-accounts`, `social-account-save`, `social-account-connect`, `social-account-disconnect`, `social-oauth-start`, `social-oauth-complete` | Social account and OAuth modules |
| Social planning/publishing | `social-calendars`, `social-calendar-get`, `social-calendar-create`, `social-generate-step`, `social-post-update`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-publish`, `social-tick` | Social calendar and publisher modules |
| Social engagement/analytics | `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-save`, `social-reply-send`, `social-reply-ignore`, `social-metrics-sync`, `social-ads-sync`, `social-report`, `social-market` | Social inbox, reply, metrics, ads and report modules |

| Automatic work | `automation-monitor` | Read-only view over calendar pulls, scheduled posts and site extractions |
| Workflow definitions and execution | `workflow-template-list`, `workflow-validation-template`, `workflow-template-create`, `workflow-template-revise`, `workflow-template-publish`, `workflow-start`, `workflow-instance-page`, `workflow-instance-get`, `workflow-transition`, `workflow-complete`, `workflow-approval-request`, `workflow-approval-decide`, `workflow-control`, `workflow-assignment-set`, `workflow-reopen` | `handleWorkflowAction` in `api/_lib/workflows.ts` |
| Ideas | `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert`, `idea-evaluate`, `audit-history`, `attachments-page`, `attachment-upload` | `ideasPage` / `ideaGet` / `ideaSave` / `ideaTransition` / `ideaConvert` / `ideaEvaluate` / `auditHistoryPage` / `attachmentsPage` / `attachmentUpload` |
### 2.1 Complete action-to-handler map (143 actions)

Extracted from the `switch (action)` in `api/_lib/db.ts` and cross-checked against the `DB_ACTIONS` registry in `api/_lib/dbActions.ts` at baseline `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818` (2026-12-20): both declare 143 actions. The earlier 124-action inventory omitted the 14 workflow actions and five Idea actions listed at the end of this table. `website-pricing-public` is an inline 405 for POST (the GET is served before the dispatcher). This table pins the exact action string to its dispatcher handler; per-handler authorization evidence is still tracked separately.

| # | Action | Handler |
|---|---|---|
| 1 | `website-pricing-public` | `inline response (no handler)` |
| 2 | `website-addons-admin` | `websiteAddonsAdmin` |
| 3 | `website-addons-save` | `websiteAddonsAdmin` |
| 4 | `website-addons-history` | `websiteAddonsAdmin` |
| 5 | `website-pricing-access` | `websitePricingAdmin` |
| 6 | `website-pricing-admin` | `websitePricingAdmin` |
| 7 | `website-pricing-save` | `websitePricingAdmin` |
| 8 | `website-pricing-history` | `websitePricingAdmin` |
| 9 | `chatbot-list` | `handleChatbotAction` |
| 10 | `chatbot-whatsapp-connect` | `handleChatbotAction` |
| 11 | `chatbot-telegram-connect` | `handleChatbotAction` |
| 12 | `chatbot-meta-link` | `handleChatbotAction` |
| 13 | `chatbot-save` | `handleChatbotAction` |
| 14 | `chatbot-details` | `handleChatbotAction` |
| 15 | `chatbot-answer-save` | `handleChatbotAction` |
| 16 | `chatbot-answer-delete` | `handleChatbotAction` |
| 17 | `chatbot-test` | `handleChatbotAction` |
| 18 | `chatbot-thread` | `handleChatbotAction` |
| 19 | `chatbot-resume` | `handleChatbotAction` |
| 20 | `chatbot-staff-send` | `handleChatbotAction` |
| 21 | `assistant-propose` | `proposeViaToken` |
| 22 | `query` | `runQuery` |
| 23 | `contacts-page` | `runContactsPage` |
| 24 | `companies-page` | `runCompaniesPage` |
| 25 | `get` | `runGet` |
| 26 | `count` | `runCount` |
| 27 | `write` | `runWrite` |
| 28 | `board` | `runBoard` |
| 29 | `dashboard` | `runDashboard` |
| 30 | `global-search` | `runGlobalSearch` |
| 31 | `notifications` | `runNotifications` |
| 32 | `competitor-overview` | `runCompetitorOverview` |
| 33 | `competitors-page` | `runCompetitorsPage` |
| 34 | `competitor-detail` | `runCompetitorDetail` |
| 35 | `competitor-capability-coverage` | `runCompetitorCoverage` |
| 36 | `competitor-compare` | `runCompetitorCompare` |
| 37 | `market-insights` | `runMarketInsights` |
| 38 | `assistant-models` | `getAssistantModels` |
| 39 | `assistant-settings` | `getAssistantSettings` |
| 40 | `assistant-provider-test` | `testAssistantProvider` |
| 41 | `assistant-provider-save` | `saveAssistantProvider` |
| 42 | `assistant-provider-options` | `setProviderOptions` |
| 43 | `assistant-provider-delete` | `deleteAssistantProvider` |
| 44 | `assistant-provider-models` | `refreshProviderModels` |
| 45 | `assistant-provider-retest` | `retestAssistantProvider` |
| 46 | `assistant-provider-probe` | `probeAssistantProvider` |
| 47 | `assistant-settings-update` | `updateAssistantSettings` |
| 48 | `assistant-chat` | `runAssistantChat` |
| 49 | `assistant-proposals` | `listProposals` |
| 50 | `assistant-proposal-decide` | `decideProposal` |
| 51 | `assistant-proposal-apply` | `applyProposal` |
| 52 | `comms-ingest` | `ingestComms` |
| 53 | `comms-queue` | `pullCommsQueue` |
| 54 | `comms-results` | `recordCommsResults` |
| 55 | `comms-timeline` | `readCommsTimeline` |
| 56 | `comms-log` | `logComms` |
| 57 | `campaign-signals` | `campaignSignals` |
| 58 | `icp-profiles` | `listIcpProfiles` |
| 59 | `icp-profile-save` | `saveIcpProfile` |
| 60 | `icp-profile-delete` | `deleteIcpProfile` |
| 61 | `campaign-save` | `saveCampaign` |
| 62 | `campaigns` | `listCampaigns` |
| 63 | `campaign-get` | `getCampaign` |
| 64 | `campaign-approve` | `approveCampaign` |
| 65 | `offer-sources` | `offerSources` |
| 66 | `templates-list` | `listTemplates` |
| 67 | `templates-sync` | `syncTemplates` |
| 68 | `prospects-overview` | `prospectsOverview` |
| 69 | `prospects-list` | `prospectsList` |
| 70 | `prospect-stage` | `prospectSetStage` |
| 71 | `channel-feeds` | `channelFeedsOverview` |
| 72 | `channel-feed-add` | `channelFeedAdd` |
| 73 | `channel-feed-remove` | `channelFeedRemove` |
| 74 | `channel-feed-rotate` | `channelFeedRotate` |
| 75 | `channel-feed-sync` | `channelFeedSync` |
| 76 | `work-matching` | `workMatchingOverview` |
| 77 | `work-post-add` | `workPostAdd` |
| 78 | `work-post-status` | `workPostStatus` |
| 79 | `work-post-remove` | `workPostRemove` |
| 80 | `work-profile-save` | `workProfileSave` |
| 81 | `jobs` | `listJobs` |
| 82 | `job-get` | `getJob` |
| 83 | `job-create` | `createExtractionJob` |
| 84 | `job-step` | `runJobStep` |
| 85 | `job-stop` | `stopJob` |
| 86 | `assistant-enrich-company` | `enrichCompanyFromWebsite` |
| 87 | `assistant-skills` | `listSkills` |
| 88 | `assistant-skill-get` | `getSkill` |
| 89 | `assistant-skill-save` | `saveSkill` |
| 90 | `assistant-skill-enable` | `setSkillEnabled` |
| 91 | `assistant-skill-delete` | `deleteSkill` |
| 92 | `assistant-skill-import` | `importSkill` |
| 93 | `assistant-eval-start` | `evalStart` |
| 94 | `assistant-eval-step` | `evalStep` |
| 95 | `assistant-eval-history` | `evalHistory` |
| 96 | `api-tokens` | `listApiTokens` |
| 97 | `api-token-mint` | `mintApiToken` |
| 98 | `api-token-revoke` | `revokeApiToken` |
| 99 | `social-accounts` | `listSocialAccounts` |
| 100 | `social-account-save` | `saveSocialAccount` |
| 101 | `social-account-connect` | `connectSocialAccount` |
| 102 | `social-account-disconnect` | `disconnectSocialAccount` |
| 103 | `social-oauth-start` | `oauthStart` |
| 104 | `social-oauth-complete` | `completeSocialOAuth` |
| 105 | `social-calendars` | `listCalendars` |
| 106 | `social-calendar-get` | `getCalendar` |
| 107 | `social-calendar-create` | `createCalendar` |
| 108 | `social-generate-step` | `generateStep` |
| 109 | `social-post-update` | `updatePost` |
| 110 | `social-post-approve` | `approvePosts` |
| 111 | `social-post-reject` | `rejectPost` |
| 112 | `social-post-schedule` | `schedulePost` |
| 113 | `social-publish` | `publishPost` |
| 114 | `social-tick` | `tick` |
| 115 | `social-replies` | `listReplies` |
| 116 | `social-replies-sync` | `syncReplies` |
| 117 | `social-reply-draft` | `draftReply` |
| 118 | `social-reply-save` | `saveReplyDraft` |
| 119 | `social-reply-send` | `sendReply` |
| 120 | `social-reply-ignore` | `ignoreReply` |
| 121 | `social-metrics-sync` | `syncMetrics` |
| 122 | `social-ads-sync` | `syncAds` |
| 123 | `social-report` | `monthlyReport` |
| 124 | `social-market` | `marketLibrary` |
| 125 | `workflow-template-list` | `handleWorkflowAction` |
| 126 | `workflow-validation-template` | `handleWorkflowAction` |
| 127 | `workflow-template-create` | `handleWorkflowAction` |
| 128 | `workflow-template-revise` | `handleWorkflowAction` |
| 129 | `workflow-template-publish` | `handleWorkflowAction` |
| 130 | `workflow-start` | `handleWorkflowAction` |
| 131 | `workflow-instance-get` | `handleWorkflowAction` |
| 132 | `workflow-transition` | `handleWorkflowAction` |
| 133 | `workflow-complete` | `handleWorkflowAction` |
| 134 | `workflow-approval-request` | `handleWorkflowAction` |
| 135 | `workflow-approval-decide` | `handleWorkflowAction` |
| 136 | `workflow-control` | `handleWorkflowAction` |
| 137 | `workflow-assignment-set` | `handleWorkflowAction` |
| 138 | `workflow-reopen` | `handleWorkflowAction` |
| 139 | `ideas-page` | `ideasPage` |
| 140 | `idea-get` | `ideaGet` |
| 141 | `idea-save` | `ideaSave` |
| 142 | `idea-transition` | `ideaTransition` |
| 143 | `idea-convert` | `ideaConvert` |

## 3. API token security model

Bearer tokens use the `aqc_` prefix, are hashed with SHA-256 for lookup, resolve to exactly one workspace and a fixed scope set, and are checked on each request. Revoked tokens stop working on the next call because resolution requires `revoked_at is null`. The token is not a general-purpose user session.

```mermaid
flowchart TD
  A[Authorization Bearer aqc_token] --> B[Extract token]
  B --> C[SHA-256 hash]
  C --> D[Lookup non-revoked token and update last_used_at]
  D --> E{Token found?}
  E -->|No| F[401]
  E -->|Yes| G[Resolve workspace and scopes]
  G --> H[Resolve action or collection requirement]
  H --> I{Action supported for tokens?}
  I -->|No| J[403]
  I -->|Yes| K{Required scope present?}
  K -->|No| L[403]
  K -->|Yes| M[Execute within token workspace]
```

### Verified token restrictions

- Supported scopes include read scopes for companies, contacts, opportunities and competitors; proposal read/create; assistant chat; and communication write/queue.
- Generic `query`, `get` and `count` actions resolve scope through an explicit collection allow-list.
- Chatbot administration explicitly refuses API-token callers.
- An API token may submit an assistant proposal but cannot decide or apply it.
- Token management actions are not exposed to API tokens; mint/revoke requires a signed-in Firebase session with verified email.
- Mint returns the raw `aqc_` secret once to the authenticated caller; the database stores the SHA-256 hash and display prefix, not the recoverable secret. Never log or persist the raw response token.
- The base `api_tokens` table has no `created_by` column; do not claim that the creator is persisted in that row. Confirm any separate audit-log attribution before relying on it.
- OAuth callback is a browser redirect, not an API-token operation.

### Required security tests

- Invalid, expired/revoked and malformed tokens.
- Token from workspace A attempting to access workspace B.
- Valid token with missing scope.
- Token action not present in the allow-list.
- Generic collection not present in the collection allow-list.
- Token attempts to apply an assistant proposal, manage providers, access chatbot administration or mint/revoke tokens.
- Revocation takes effect immediately on the next request.
- No raw token value appears in DB rows, logs, audit details or API responses.

## 4. Authorization matrix still to be completed

For every action above, add one row with:

| Required field | What must be recorded |
|---|---|
| Action | Exact string dispatched in `db.ts` |
| Entry point | Frontend service caller, webhook, cron or external integration |
| Identity mode | Firebase session, API token, provider webhook secret/signature, cron secret, public |
| Workspace resolution | Exact trusted source of workspace ID |
| Permission | Role/ownership/token scope or explicit admin check |
| Record scope | Every read/write predicate and related-record workspace join |
| Data impact | Tables read/written and whether transaction is used |
| Side effects | Provider calls, email, social post, webhook response, background job |
| Idempotency | Request/event key and duplicate behavior |
| Tests | Positive, unauthenticated, cross-workspace, forbidden, invalid input, retry/concurrency |

Do not infer that authentication automatically implies authorization. The dispatcher authenticates the caller, but each domain's record-level checks still need to be traced and tested.

## 5. Important exceptions outside the generic DB action endpoint

- `GET /api/db/website-pricing-public`: public-safe pricing read.
- `POST /api/webhooks/meta`: Meta and Telegram webhook adapter; Telegram uses its configured secret header and Meta has its own handshake/signature flow.
- `GET|POST /api/cron/social`: cron-secret-only publisher for posts already approved and due.
- `/api/channels/feed`: tokenized outbound ICS read, or cron-secret inbound feed sync when no token is supplied.
- `/api/social/oauth`: browser OAuth callback flow.
- `/api/health`, `/api/ready`, `/api/metrics`: operational endpoints; inspect exposure and authentication requirements separately.
- `GET /api/v1/openapi.json`: public API contract document; mounted in both Express and Vercel adapters.
- `/api/email/send`, `/api/sheets/fetch`: dedicated handlers with their own validation/auth contracts.

These must be included in the endpoint authorization inventory; the DB action allow-list does not cover them.

## 6. Phase 0 acceptance criteria

- [ ] Every listed DB action has a completed authorization row.
- [ ] Every non-DB endpoint has a completed identity/trust-boundary row.
- [ ] Every data read/write is tied to a workspace predicate or a documented public/system exception.
- [ ] Every outbound side effect has retry, idempotency and failure behavior documented.
- [ ] Every security claim has a corresponding test or is explicitly marked unverified.
- [ ] The route-to-service-to-action map is complete and checked against the actual React route registry.

## Commercial proposals (`commercial-proposal*`, added 2026-12-24)

Eleven signed-in actions, dispatched from `api/_lib/db.ts` through `api/_lib/commercialProposals.ts`:

| Action | Handler | Authorization | Evidence |
|---|---|---|---|
| `commercial-proposals` | `commercialProposalsPage` | Signed-in session; every query filtered by `workspace_id = auth.uid` | `api/_lib/commercialProposals.integration.test.ts` (workspace B lists nothing) |
| `commercial-proposal-get` | `commercialProposalGet` | Same; another workspace's id answers 404 | same test |
| `commercial-proposal-save` | `commercialProposalSave` | Same, plus `ensureWorkspaceFor`; refuses a tier or add-on that is not on the published price list, a line priced from an older list (`409 price_changed`), a discount with no reason or actor, and any edit to a non-draft | `commercialProposals.test.ts`, integration test |
| `commercial-proposal-issue` | `commercialProposalIssue` | Same; draft only; assigns a workspace-unique reference and marks the predecessor `superseded` | integration test (reference pattern, row status) |
| `commercial-proposal-decide` | `commercialProposalDecide` | Same; issued only; a decline requires a reason | integration test (accepted + `decided_at`) |
| `commercial-proposal-revise` | `commercialProposalRevise` | Same; copies the proposal into the next draft version with `supersedes_id` | integration test (version 2, original untouched) |
| `commercial-proposal-link-create` | `proposalLinkCreate` | Same; issued only; revokes the previous link and returns the secret once; `409 proposal_expired` past the validity | `api/_lib/commercialProposalLinks.integration.test.ts` |
| `commercial-proposal-link-revoke` | `proposalLinkRevoke` | Same; another workspace's proposal answers 404 | same test |
| `commercial-templates` | `commercialTemplates` | Same | same test (workspace B lists nothing) |
| `commercial-template-save` | `commercialTemplateSave` | Same, plus `ensureWorkspaceFor`; refuses a tier or add-on that is not on the price list; keeps no price | same test |
| `commercial-template-delete` | `commercialTemplateDelete` | Same; another workspace's template answers 404 | same test |

Two actions have **no session**, because a client has no account. They are dispatched before
authentication and touch nothing but the one proposal the link names:

| Action | Handler | Authorization | Evidence |
|---|---|---|---|
| `proposal-link-open` | `handlePublicProposalAction` | The link: 32 random bytes, matched by SHA-256 against a link that is neither revoked nor expired. Returns the fields named in `clientView` only | `api/_lib/commercialProposalLinks.integration.test.ts` (no discount reason, actor, workspace or email in the answer) |
| `proposal-link-decide` | `handlePublicProposalAction` | Same; issued only; a name is required, and a reason to decline; the first decision wins | same test (two decisions at once give one 200 and one 409) |

Unknown, malformed, expired, revoked, replaced and superseded links all answer `404 link_unavailable`.
Neither action has a request limit of its own; the size of the secret is what prevents guessing.

An API token is refused on all eleven: a proposal is signed commercial work, not an integration write.
