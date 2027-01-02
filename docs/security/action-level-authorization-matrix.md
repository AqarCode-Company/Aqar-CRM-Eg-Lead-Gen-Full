# Action-Level Authentication and Workspace Authorization Matrix

**Source baseline:** `main` @ `fdf41f125841c51e628186596b84b4c6bab1482e`  
**Evidence inspected:** `api/db/[action].ts`, `api/_lib/db.ts`, `api/_lib/dbActions.ts`, `api/_lib/tokenAuth.ts`, `api/_lib/tokenAuth.test.ts`, `api/_lib/assistant.ts`, `api/_lib/chatbotAdmin.ts`, `api/_lib/social.ts`, `api/_lib/campaigns.ts`, `api/_lib/jobs.ts`, `api/_lib/prospects.ts`, `api/_lib/channelFeeds.ts`, `api/_lib/workMatching.ts`, `api/_lib/comms.ts`, `api/_lib/websitePricing.ts`, `api/_lib/websiteAddons.ts`.  
**Purpose:** establish what is proven at the shared API boundary, what is proven for generic CRUD, and what still needs per-handler inspection. This is not a claim that every domain action has been fully security-audited.

## 1. Shared identity boundary

Every `POST /api/db/<action>` request reaches `handleDbAction`. It has two identity modes:

1. `Bearer aqc_...`: resolve token by SHA-256 hash, reject revoked/missing token, bind the identity to the token's workspace, and check the action/collection allow-list plus the required scope.
2. Otherwise: verify the Firebase ID token; reject missing/invalid/expired token; require verified email. Firebase identity's UID is used as the workspace identity by the shared data layer. The verifier caches a successfully resolved identity by raw token for the earlier of five minutes or the token's signed `exp` minus a 30-second skew (`api/_lib/firebaseTokenCache.ts`, verified 2026-12-20), so a cache entry cannot outlive the token. This remains a cache, not per-request revalidation.

The public `GET /api/db/website-pricing-public` route is handled before the POST-only check and does not use this authenticated dispatcher.

```mermaid
flowchart TD
  A[POST /api/db/action] --> B[handleDbAction]
  B --> C{Bearer aqc token?}
  C -->|Yes| D[SHA-256 lookup; revoked_at IS NULL]
  D --> E[Resolve token workspace and scopes]
  E --> F{Action or collection allow-listed?}
  F -->|No| G[403]
  F -->|Yes| H{Required scope present?}
  H -->|No| G
  H -->|Yes| I[Token identity: workspace-bound]
  C -->|No| J[Verify Firebase ID token]
  J --> K{Token valid and email verified?}
  K -->|No| L[401 / 403 / 503]
  K -->|Yes| M[Firebase identity]
  I --> N[Action dispatcher]
  M --> N
  N --> O[Domain handler and data access]
  O --> P[JSON result]
```

### Proven controls

- Firebase email verification cannot be weakened through the `authenticateRequest` options argument.
- API token is not a Firebase user session and is explicitly blocked from actions not present in `TOKEN_ACTIONS`.
- Generic token reads (`query`, `get`, `count`) require a collection in `TOKEN_COLLECTIONS`.
- Generic token writes are not allowed.
- Chatbot admin explicitly rejects API-token callers.
- API token can submit an assistant proposal but cannot decide or apply it.
- API-token lifecycle actions are not available to API-token callers.
- Token lookup and `last_used_at` update occur in one SQL statement; revoked and expired tokens no longer resolve.
- New API tokens expire after 90 days. Migration `0085_api_token_expiry.sql` gives pre-existing tokens a 90-day grace period from migration time and makes expiry non-null.

## 2. Exact API-token action and collection grants

The following is copied from the current `TOKEN_ACTIONS` and `TOKEN_COLLECTIONS` code contract.

| Action | Required scope |
|---|---|
| `companies-page` | `companies:read` |
| `contacts-page` | `contacts:read` |
| `board` | `opportunities:read` |
| `competitors-page`, `competitor-detail`, `competitor-overview`, `competitor-capability-coverage`, `competitor-compare`, `market-insights` | `competitors:read` |
| `assistant-proposals` | `proposals:read` |
| `assistant-propose` | `proposals:create` |
| `assistant-chat` | `assistant:chat` |
| `comms-ingest`, `comms-results` | `comms:write` |
| `comms-queue` | `comms:queue` |

Generic read collections:

- `companies` → `companies:read`
- `contacts` → `contacts:read`
- `opportunities` → `opportunities:read`
- `competitors`, `competitorServices`, `competitorMarketPresence`, `competitorDigitalPresence`, `competitorTechClaims`, `competitorPricingObservations`, `competitorReviews`, `competitorCompanyLinks` → `competitors:read`

No other generic collection is token-readable. `competitorEvidenceLinks`, `evidenceSources`, `marketNeeds`, `marketPains`, and `competitorFindings` are not in the current token collection allow-list; do not assume the competitor scope grants them.

## 3. Domain action matrix

All actions below are authenticated by the shared Firebase boundary unless explicitly identified as API-token-capable or public. “Handler-level authorization not yet proven” means the domain function must be inspected for workspace predicates, ownership, admin/role checks, and record-level validation before this matrix can be marked complete.

| Domain | Actions | Shared identity | Handler-level authorization status |
|---|---|---|---|
| Workflow engine | `workflow-template-list`, `workflow-validation-template`, `workflow-template-create`, `workflow-template-revise`, `workflow-template-publish`, `workflow-start`, `workflow-instance-page`, `workflow-instance-get`, `workflow-transition`, `workflow-complete`, `workflow-approval-request`, `workflow-approval-decide`, `workflow-control`, `workflow-assignment-set`, `workflow-reopen` | Firebase only | [x] Every template/version/stage/transition/instance/run/event/approval/assignment query carries the workspace ID; writes are gated by the shared read-only guard. `workflows.security.test.ts` covers list reads, validation-template seeding, template creation, foreign template revise/publish, foreign instance transition/complete/approval/control/assignment/reopen, foreign instance reads/starts and read-only denial. `workflowMachine.test.ts` covers transition/approval state invariants. Assignment is intentionally limited to the workspace owner until membership/RBAC is implemented |
| Website pricing/add-ons | `website-pricing-public`, `website-addons-admin`, `website-addons-save`, `website-addons-history`, `website-pricing-access`, `website-pricing-admin`, `website-pricing-save`, `website-pricing-history` | Firebase; token action not allow-listed | [x] Both modules enforce the server-side pricing-admin allow-list before global catalog mutation; public pricing uses a separate minimal projection. PostgreSQL integration tests verify public projection, protected fields and audit history. Mutations and history are transaction/audit-backed. These are global catalog controls, not workspace-owned records; API tokens cannot reach them |
| Reference data, communications and operations monitors | `reference-data`, `comms-ingest`, `comms-queue`, `comms-results`, `comms-timeline`, `comms-monitor`, `comms-log`, `automation-monitor` | Firebase; queue/ingest token scopes are explicit | [x] Reference data resolves every collection through the workspace scope map. Communications monitor, timeline, manual log, ingest, queue and result writes scope records and related company/contact rows to the caller workspace; queue claims are atomic and idempotent. `comms.integration.test.ts` covers foreign company/contact IDs, cross-workspace reads and concurrent claims. Automation monitor queries feeds, jobs and social posts only by workspace. `comms-ingest/results` and manual logging are shared-rate-limited |
| Chatbot administration | `chatbot-list`, `chatbot-whatsapp-connect`, `chatbot-telegram-connect`, `chatbot-meta-link`, `chatbot-save`, `chatbot-details`, `chatbot-answer-save`, `chatbot-answer-delete`, `chatbot-test`, `chatbot-thread`, `chatbot-resume`, `chatbot-staff-send` | Firebase only; token explicitly refused | PR #151 adds a workspace-qualified channel-conversation FK and guards inbound conversation conflict updates; PR #152 scopes outbound delivery claims to matching message/account/conversation/bot relationships; PR #154 adds a workspace-qualified handoff-to-conversation FK. `chatbot.integration.test.ts` exercises foreign-workspace answer save/delete, handoffs and decisions, tenant isolation, concurrent webhook replay, one staff-send per request ID and no retry after uncertain provider outcomes. Remaining: provider-side reconciliation for uncertain sends so operators can distinguish delivered from not delivered without replaying the send |
| Generic CRM reads | `query`, `get`, `count`, `contacts-page`, `companies-page`, `board`, `activities-list`, `dashboard`, `global-search`, `notifications` | Firebase; selected collections token-readable | [x] Generic query/get/count bind the caller workspace; collection and token allow-lists are server-owned. `scope.integration.test.ts` covers market/place/competitor/prospect/company joins and foreign IDs; `globalSearch.integration.test.ts` covers foreign matches and deleted rows; `activitiesScope.integration.test.ts`, `companyCard.integration.test.ts`, `dbCompaniesPage.test.ts`, `dbContactsPage.test.ts`, `dbPagination.integration.test.ts` cover projections, filtering and stable pagination. Remaining: final per-action negative tests for less-used dashboard/notification projections |
| Generic CRM writes | `write` | Firebase only; token denied | [x] Transactional batch; BE-01/02 enforce self-only ID-scoped writes, immutable ownership and demo flags; BE-05 validates the server-owned relationship allowlist and locks parent/child rows; ID-scoped generic deletes are refused. `workspaceGuardWiring.test.ts` asserts write guards are wired into every major mutation family; `workspaceGuard.test.ts` verifies demo/read-only denial before SQL. Specialized handlers are tracked separately below |
| Competitor intelligence | `competitor-overview`, `competitors-page`, `competitor-detail`, `competitor-capability-coverage`, `competitor-compare`, `competitor-markets-set`, `market-insights` | Firebase; selected reads token-capable | [x] Competitor-market assignment validates both competitor and sector ownership; `competitorMarkets.security.test.ts` proves foreign competitor IDs and read-only workspaces fail closed. `dbCompetitor.test.ts` asserts workspace predicates across every registered competitor endpoint, `competitorCoverage.test.ts` checks linked-source workspace joins, and `scope.integration.test.ts` exercises foreign-workspace competitor IDs and market/place filters. Market-performance and market-system projections use workspace-qualified company/competitor/solution joins |
| Assistant settings/providers | `assistant-models`, `assistant-settings`, `assistant-provider-test`, `assistant-provider-save`, `assistant-provider-options`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-retest`, `assistant-provider-probe`, `assistant-settings-update` | Firebase only | [x] Provider settings and secrets are workspace-scoped; secret values are sealed server-side and not returned to the browser. `assistantProvider.security.test.ts` verifies foreign provider IDs cannot be saved, retested, probed, refreshed, changed or deleted across workspaces. `providers.ts` rejects private provider hosts, disallows production localhost/custom ports, blocks redirects and applies a 15-second timeout; `safeFetch.ts` pins the resolved public address to the socket, and `safeFetch.test.ts` plus `providers.test.ts` cover the SSRF boundary. Provider test/retest/model-refresh/probe and company enrichment are limited to 10 calls per workspace per 10 minutes (migration `0090_assistant_provider_call_rate_limits.sql`). Remaining: explicit secret rotation/revocation tests
| Assistant chat/proposals | `assistant-chat`, `assistant-proposals`, `assistant-proposal-decide`, `assistant-proposal-apply`, `assistant-propose` | Firebase; `assistant-chat` and proposal read/create have explicit token scopes; decide/apply remain signed-in only | [x] Chat messages, proposal reads, decisions and apply operations are workspace-scoped. `assistantTarget.integration.test.ts` prevents proposals from naming foreign records; `proposalApply.integration.test.ts` verifies approval-only apply, exact target ownership, immutable approved values, atomic audit/source/state writes and refusal of foreign-workspace companies. Token scope tests deny mutation and apply actions |
| Communications | `comms-ingest`, `comms-queue`, `comms-results`, `comms-timeline`, `comms-log` | Firebase; ingest/queue/results token-capable with scopes | PR #153 validates contact ownership and company/contact pairing in manual logs and agent ingestion, and hides invalid legacy contact links from timeline projections. PR #155 requires a claimed outbox row before accepting send results, serializes state transitions and rejects contradictory/replayed terminal results. A shared per-workspace limit of 120 requests per 10 minutes now bounds `comms-ingest` and `comms-results` (migration `0089_channel_sync_and_comms_rate_limits.sql`). Continue reviewing queue worker trust model, event origin validation and provider reconciliation |
| Solution Studio | `solution-briefs-page`, `solution-brief-get`, `solution-brief-save`, `solution-requirement-save`, `solution-requirement-update`, `solution-requirement-delete`, `solution-risk-save`, `solution-risk-update`, `solution-risk-delete`, `solution-features-page`, `solution-feature-save`, `solution-feature-delete`, `solution-blueprint-get`, `solution-blueprint-save`, `solution-blueprint-step-save`, `solution-blueprint-step-delete`, `solution-brief-provenance`, `solution-brief-link-proposal` | Firebase only | [x] Briefs, requirements, risks, features, blueprint steps and proposal provenance are workspace-qualified; writes use the read-only guard and transactional audit rows. `solutions.integration.test.ts` covers foreign brief reads, demo workspace denial and proposal links; `solutions.sql.test.ts` verifies workspace filters and input bounds; `solutionBlueprint.sql.test.ts` covers feature/step writes, swaps, audit and relationship restrictions; `solutionProvenance.integration.test.ts` covers cross-workspace proposal links and uniqueness |
| Web search and evidence proposals | `web-search-run`, `web-search-results`, `web-search-decide` | Firebase only; API tokens explicitly refused | [x] Market/country/region inputs are resolved under the caller workspace; only market/place terms are sent to the server-side provider. Runs, proposals, evidence sources and audit rows remain workspace-scoped; decisions are atomic and idempotent. `webSearch.integration.test.ts` covers foreign workspace denial, cross-tab run limits, daily quota, provider failures, URL cleanup, proposal/source lifecycle and all-or-none decisions. Shared limit: 20 runs per workspace per 10 minutes |
| Page re-read and review | `page-changes`, `page-change-review` | Firebase only; API tokens explicitly refused | [x] The re-read worker is a bounded system job; the user-facing page-change list filters both price observations and evidence sources by workspace and joins competitors on matching workspace. Review updates only cited records in the caller workspace and writes audit rows in the same statement. `page-changes.journey.e2e.mjs` verifies a changed price page is visible only to the owner and that review clears the change without rewriting the commercial amount |
| Research projects and findings | `research-projects-page`, `research-brief`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-item-save`, `research-item-delete`, `research-finding-save`, `research-finding-delete`, `research-validation-save`, `research-brief-links` | Firebase only | [x] Project, item, finding, validation and cross-app brief-link actions validate workspace, company, source and related record ownership. `research.integration.test.ts` covers foreign project/source access, demo workspace denial, state transitions and source-backed findings; `researchBriefLinks.integration.test.ts` verifies cross-workspace rejection, canonical-record reuse and transactional audit |
| Audit history | `audit-history` | Firebase only | [x] Audit reads require one explicit entity and entity ID, bind the caller workspace first, return a bounded page newest-first, and expose actor plus before/after snapshots without allowing arbitrary table selection. `auditHistory.test.ts` verifies foreign record IDs return an empty result and that workspace/entity/entity ID remain bound parameters |
| Attachments and object storage | `attachments-page`, `attachment-upload` | Firebase only | [x] Attachment list/upload verifies the parent record is in the caller workspace, validates kind/size/base64 and stores metadata plus audit in one statement. Object keys are generated under a non-colliding workspace prefix; signed downloads are time-limited. `attachments.sql.test.ts` covers foreign/missing parents, oversized/invalid content and listing scope; `mediaStore.test.ts` covers signing and key-prefix safety. Uploads are limited to 120 per workspace per 10 minutes |
| Evidence library and citations | `evidence-library-page`, `evidence-source-save`, `evidence-link-save`, `evidence-link-delete` | Firebase only | [x] Sources and citations are workspace-scoped, URL/date inputs are validated, citation targets must belong to the same workspace, and withdraw preserves canonical records with an audit entry. `evidence.integration.test.ts` covers duplicate source behavior, malformed input, foreign citation rejection, capability-key restrictions, withdrawal and demo workspace denial |
| Delivery operations | `delivery-projects-page`, `delivery-project-get`, `delivery-project-save`, `delivery-milestone-save`, `delivery-deliverable-save`, `delivery-project-link`, `delivery-project-expansion-link`, `delivery-checklist-page`, `delivery-checklist-save`, `delivery-onboarding-start` | Firebase only | [x] Project, milestone, deliverable, checklist, onboarding and expansion actions validate workspace ownership and linked company/opportunity/proposal relationships. `delivery.integration.test.ts` covers foreign project/milestone IDs, cross-workspace links, partial edits, duplicate project creation and one-time onboarding; blueprint/expansion/selected-proposal suites verify provenance and attribution |
| Commercial proposals and templates | `proposal-link-open`, `proposal-link-decide`, `commercial-proposals`, `commercial-proposal-get`, `commercial-proposal-save`, `commercial-proposal-issue`, `commercial-proposal-decide`, `commercial-proposal-revise`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-templates`, `commercial-template-save`, `commercial-template-delete` | Firebase for owner actions; public link decisions use an opaque one-time capability | [x] Proposal/catalog/template reads and writes are workspace-scoped; issued documents are immutable snapshots, approvals record the workspace actor, and competing revisions serialize. `commercialProposals.integration.test.ts` covers foreign IDs, cross-workspace catalog isolation, price-list/promotion rules, revision races, invoices and approvals. `commercialProposalLinks.integration.test.ts` verifies opaque secrets, single-use decisions, expiry/revocation and owner-workspace isolation |
| Market systems and pricing | `market-systems-map`, `hospitality-systems-add`, `company-pains-get`, `company-business-profile-get`, `company-business-profile-save`, `company-business-coverage`, `company-pain-set`, `pain-idea`, `market-pricing-map`, `price-package-save`, `price-promotion-save`, `market-performance` | Firebase only | [x] System, pain, profile, package and promotion reads/writes are workspace-scoped; company/sector/system relationships are validated before mutation. `marketSystems.integration.test.ts` covers foreign-workspace pain-to-idea and market mapping, `marketPricing.integration.test.ts` proves cross-workspace prices are not visible and validates package/offer constraints, and `marketPerformance.integration.test.ts` covers source and denominator integrity |
| Idea lifecycle | `ideas-page`, `idea-get`, `idea-save`, `idea-transition`, `idea-convert`, `idea-evaluate` | Firebase only | [x] Idea reads/updates are workspace-qualified; saves validate company/sector ownership, transitions lock the workspace-owned idea, conversion validates the target opportunity and is idempotent. `ideas.integration.test.ts` covers foreign idea reads/renames, foreign sector/company references, concurrent transitions and cross-workspace conversion; `businessJourney.integration.test.ts` covers the lifecycle through delivery |
| Campaigns/ICP | `campaign-signals`, `icp-profiles`, `icp-profile-save`, `icp-profile-delete`, `campaign-save`, `campaigns`, `campaign-get`, `campaign-approve`, `offer-sources` | Firebase only | [x] ICP list/save/delete and campaign list/get/approve are workspace-scoped; campaign edits lock the draft row, validate every selected company under the caller workspace, and write steps/targets transactionally with workspace IDs. Approval is a workspace-owner action in the current single-owner model; `campaigns.security.test.ts` verifies foreign-workspace campaign approval and ICP profile save/delete are 404, and read-only workspaces cannot start approval. Suppression/consent and target-address validation remain separate functional gates |
| Provider templates | `templates-list`, `templates-sync` | Firebase only | [x] Sync conflict-upserts preserve existing workspace ownership and have PostgreSQL regression coverage (PR #148). `messageTemplates.integration.test.ts` proves a foreign template row is not updated while the caller workspace receives its own row; `messageTemplates.test.ts` validates provider response shape and supported placeholders |
| Prospect qualification | `prospects-overview`, `prospects-coverage`, `prospects-list`, `prospect-stage`, `company-card`, `record-card`, `followups-list`, `followup-restart` | Firebase only | [x] Prospect queries and linked activity/engagement/region/source joins are workspace-qualified; stage updates verify company and pipeline-stage ownership and write stage history under the same workspace. `prospects.test.ts` validates filter/facet parameterization and stage constraints; `recordCard.integration.test.ts`, `followups.integration.test.ts`, `companyCard.integration.test.ts`, `scope.integration.test.ts` cover foreign workspace IDs and related joins |
| Channel feeds | `channel-feeds`, `channel-feed-read`, `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync` | Firebase only on DB actions | [x] Workspace-qualified feed/night reads and writes, related-company ownership checks, and workspace-qualified feed-night FK are implemented. Outbound bearer tokens are SHA-256 hashed in `out_token_hash`; the raw value is returned only by create/rotate and is never included in list responses. Migration `0091_channel_feed_token_hash.sql` backfills existing tokens and clears plaintext `out_token`; `channelFeeds.security.test.ts` and `feed.test.ts` verify digest-only persistence and lookup. Inbound calendar fetch validates every redirect hop and caps time/bytes. Shared limits: 120 outbound feed reads and 30 manual inbound syncs per workspace per 10 minutes. `channelFeedRetry.integration.test.ts` covers retry and concurrency; rollback of migration 0091 intentionally revokes existing feed URLs, which owners must rotate |
| Web search | `web-search-run` | Firebase only; API-token action explicitly refused | Provider request sends only market/place query terms and uses a server-only Tavily key. A shared per-workspace limit of 20 requests per 10 minutes is enforced before the provider call (migration `0088_web_search_rate_limit.sql`); continue validating query length, response size and proposal persistence/tenant ownership |\n| Website check (BR-75) | `website-check` | Firebase only; token explicitly refused | The address is read from the client record in the caller's workspace, never from the request. Every redirect hop resolves all A/AAAA records, rejects private/reserved answers and pins the socket to the validated address through `safeFetch.ts`; ports 80 and 443 only, four hops, 10 s, 600 KB; nothing is stored. A shared per-workspace limit of 20 checks per 10 minutes is enforced before the handler runs (migration `0087_website_check_rate_limit.sql`). |
| Work matching | `work-matching`, `work-post-add`, `work-post-status`, `work-post-remove`, `work-profile-save` | Firebase only | [x] Skill-profile and work-post reads/writes are scoped to the authenticated workspace; status/delete mutations require both record ID and workspace ID. No shared cross-workspace profile data is exposed by these handlers; `workMatching.security.test.ts` verifies foreign post status/delete mutations are 404 and read-only workspaces are refused |
| Extraction jobs | `jobs`, `job-get`, `job-create`, `job-step`, `job-stop` | Firebase only | [x] Job-item reads, batch selection, state updates, aggregates and parent-job mutations are workspace-scoped; company joins are workspace-qualified. `jobs.integration.test.ts` covers foreign legacy items, atomic concurrent claims, expired leases, worker crash recovery, counter repair, stop boundaries and exactly-once processing. Resource budgets and external-domain fetch limits remain separate review gates |
| Assistant enrichment/skills/evaluation | `assistant-enrich-company`, `assistant-skills`, `assistant-skill-get`, `assistant-skill-save`, `assistant-skill-enable`, `assistant-skill-delete`, `assistant-skill-import`, `assistant-eval-start`, `assistant-eval-step`, `assistant-eval-history` | Firebase only | [x] Skill CRUD/import, version history, evaluation start/step/history and provider/run relationships are workspace-scoped. `assistantSkills.integration.test.ts` covers per-workspace skill isolation, foreign-workspace evaluation attempts, foreign result collisions, provider failures and disabled-by-default imports. Company enrichment is limited to 10 calls per workspace per 10 minutes (migration `0090_assistant_provider_call_rate_limits.sql`), `assistant-enrich-company` validates company ownership before any network access; `assistantEnrich.security.test.ts` covers foreign-company and read-only denial, while `webTools.test.ts` covers private hosts, robots, non-text content and source-backed extraction. Continue reviewing import trust, tool allow-list and execution budgets |
| API token management | `api-tokens`, `api-token-mint`, `api-token-revoke` | Firebase verified-email session only; API-token callers cannot mint or revoke | [x] Mint returns the raw secret once; only its SHA-256 hash/prefix are stored, and migration `0093` enforces global hash uniqueness. New tokens expire after 90 days; pre-existing tokens receive a 90-day migration grace period. Creation/revocation audit rows retain workspace and actor attribution. `tokenAuth.test.ts` and `tokenAuth.integration.test.ts` cover workspace binding, expiry, revocation, scope enforcement, allowed collections and refusal of token/provider/settings/decision mutations; `apiTokenHash.integration.test.ts` verifies duplicate hashes are rejected across workspaces |
| Social accounts/OAuth | `social-accounts`, `social-account-save`, `social-account-connect`, `social-account-disconnect`, `social-oauth-start`, `social-oauth-complete` | Firebase for start; signed callback state for Meta redirect | [x] OAuth state is persisted by SHA-256 hash, bound to workspace/account/dropped scopes, expiry checked, and atomically consumed once (PR #136 merged). PR #150 adds workspace-qualified company joins and summary-count subqueries with a legacy-row regression; continue callback redirect and credential-lifecycle review |
| Social calendar/publishing | `social-calendars`, `social-calendar-get`, `social-calendar-create`, `social-generate-step`, `social-post-update`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-publish`, `social-tick` | Firebase only | Calendar, account, post, progress and related company queries use workspace-qualified predicates; composite FKs bind calendar/account/post ownership. Publish only claims approved/scheduled posts under workspace and status predicates, and the scheduled worker claims due rows atomically. `socialPostTransitions.test.ts`, `socialPublish.test.ts` and `socialInbox.integration.test.ts` cover stale edits, approval/publish state, atomic claims and replay prevention. Remaining: approval-authority evidence in the single-owner model and provider retry/idempotency proof |
| Social engagement/analytics | `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-save`, `social-reply-send`, `social-reply-ignore`, `social-metrics-sync`, `social-ads-sync`, `social-report`, `social-market` | Firebase only | PR #147 adds PostgreSQL coverage for foreign/mismatched inbox rows; draft, ignore and send paths require the linked account to share the reply workspace and approved state where required. PR #149 scopes metrics/ad-read conflict updates to the existing row workspace and counts only successful writes. Shared per-workspace limits of 30/10 minutes protect replies, metrics and ads sync. `socialInbox.integration.test.ts` and `socialPublish.test.ts` cover send/claim state transitions; `socialTenancy.test.ts` asserts workspace-qualified company joins. `socialInbox.integration.test.ts` verifies foreign-workspace reply operations, approved-state gates, closed-window restrictions, concurrent claims and replay behavior; shared per-workspace limits protect sync actions. Remaining: verify global market-library projection and provider retry/replay semantics |

**Important:** the table's Firebase identity column describes authentication at the shared dispatcher, not proof that every handler enforces a distinct role or record-level permission. The current shared identity type does not itself express CRM roles. Handler-level checks must be evidenced from each module and tests.

## 4. Generic CRUD tenancy evidence

The shared CRUD functions provide concrete tenant controls:

- `runQuery`: resolves a collection through a table allow-list and adds `t.<workspace_scope> = user.uid` before filters.
- `runGet`: selects by workspace scope and record ID together.
- `runCount`: includes the workspace predicate before filters.
- `runWrite`: wraps all operations in a DB transaction.
- `executeWriteOps`: calls `ensureWorkspace`, blocks writes to business tables in demo workspaces, resolves the collection through the collection allow-list, and applies the workspace scope to delete/update operations.

### Additional checks still required for generic writes

- Verify insert/upsert SQL always pins `workspace_id` to the authenticated UID and cannot be overridden by caller data.
- Verify all mutable columns are allow-listed, including immutable ownership/identity fields and server-managed audit fields.
- Verify referenced company/contact/opportunity IDs belong to the same workspace.
- Verify unique conflicts cannot update a row from another workspace.
- Verify soft-delete and hard-delete semantics are consistent across collections.
- Add negative tests for forged `ownerId`, cross-workspace related IDs, unsupported fields, demo writes, and mixed-tenant batches.

## 5. Non-DB endpoint trust-boundary inventory

These endpoints are outside `DB_ACTIONS`; they require their own threat model and tests. This list is a starting inventory, not a complete route enumeration.

| Endpoint family | Trust mechanism to verify | Main risks |
|---|---|---|
| `GET /api/db/website-pricing-public` | Public-safe data projection | Accidental exposure of internal pricing metadata or history |
| `/api/webhooks/meta` | Provider verification/signature/secret validation | Spoofed inbound messages, replay, tenant resolution, duplicate delivery |
| `/api/webhooks/resend` | Svix signature with canonical base64-encoded 32-byte signing key and five-minute timestamp tolerance | Spoofed delivery/bounce events, malformed secret configuration, replay and event correlation |
| `/api/cron/social` | `Authorization: Bearer CRON_SECRET` only; query credentials rejected (API-01 merged in PR #135) | Header-only secret handling; still verify cron secret rotation, publish idempotency and duplicate schedule execution |
| `/api/channels/feed` | Outbound per-feed token; inbound cron secret | Token entropy, rotation/revocation, tenant isolation, SSRF, ICS parsing and retry |
| `/api/social/oauth` | OAuth state and provider callback | CSRF, state replay, workspace/user mix-up, credential leakage |
| `/api/email/send` | Dedicated handler authentication/authorization | Email abuse, tenant spoofing, consent and suppression |
| `/api/sheets/fetch` | Dedicated handler authentication/authorization | SSRF, spreadsheet access leakage, external fetch limits |
| `/api/health`, `/api/ready`, `/api/metrics` | Operational exposure policy | Internal topology, metrics cardinality, sensitive labels |
| Express/Vercel route adapters | Method/body/CORS/rate-limit contract | Adapter parity and bypass around shared handler |

The route inventory must be reconciled with every file under `api/` and Express mounts in `server.ts` before closure.

## 6. Required negative-test matrix

| Test | Expected result |
|---|---|
| Missing Firebase bearer | 401 |
| Invalid/expired Firebase ID token | 401 |
| Firebase identity with unverified email | 403 |
| Firebase verifier unavailable | 503 |
| Token verified shortly before `exp`, then reused after `exp` | Rejected: the cache entry expires at the earlier of five minutes or `exp` minus 30 seconds (`api/_lib/firebaseTokenCache.ts`); covered by `firebaseTokenCache.test.ts` |
| Invalid or revoked `aqc_` token | 401 |
| Valid token with unsupported action | 403 |
| Valid token missing required scope | 403 |
| Token uses generic `write` | 403 |
| Token accesses non-allow-listed collection | 403 |
| Token attempts chatbot admin / token management / provider mutation / proposal apply | 403 |
| Workspace A reads/updates/deletes workspace B record | No data returned or changed |
| Workspace A references Workspace B company/contact in write | Reject |
| Demo workspace writes business data | 403 |
| Resend webhook with missing or malformed signing configuration | 503 before request-header checks, payload parsing, or side effects |
| Resend webhook with a valid configured secret but missing/invalid headers, expired timestamp, or mismatched signature | 401 with no payload parsing or side effects |
| Cron invalid/missing header secret, including a valid secret supplied only in the query string | Reject without publishing (API-01 regression test) |
| OAuth forged, expired, future-issued, or replayed state | Reject and do not persist credentials; state consumption is atomic and one-time (API-04 regression coverage) |
| Duplicate webhook/cron retry | One logical effect only |

## 7. Phase 0 status

**Completed in this document:** shared authentication contract, API token scope allow-list, dispatcher action groups, generic CRUD workspace predicates, and known external trust-boundary families.

**Not completed:** per-handler authorization proof, role/permission semantics, exact React route → service → action caller map, full non-DB route enumeration, and negative-test evidence for each domain. Keep these as explicit Phase 0 blockers; do not mark the platform secure solely because the shared dispatcher authenticates users.

## 8. Next execution sequence

1. Enumerate every file under `api/` and all Express route mounts; classify public, Firebase, API token, provider signature, cron secret, and feed token.
2. For every dispatcher case, inspect the actual handler and all SQL statements; record workspace predicates, linked-record tenant joins, role checks, writes, side effects and tests.
3. Trace React route components to service methods and exact action strings. Use generated `DB_ACTIONS` as the API surface baseline.
4. Add missing negative tests before changing authorization behavior.
5. Only after these results are reviewed should new universal workflow permissions be designed.

## Remaining cross-cutting closure gates

The matrix now names all **232 top-level DB dispatcher actions**. No registered DB action is missing from the inventory; `scripts/check-api-action-matrix.mjs` enforces this in CI. Inventory coverage is not a claim that every runtime risk is closed. The following items remain open and keep #18 active:

1. **Ingress abuse controls:** shared HMAC-pseudonymized PostgreSQL IP buckets now run before authentication on Vercel handlers and Express routes, with stricter route-specific limits for DB actions, email, Sheets, feeds, webhooks, OAuth, deletion callbacks and cron. Continue validating trusted proxy headers at the deployment edge and tune thresholds from production telemetry; do not trust arbitrary `X-Forwarded-For` values.
2. **Channel feed credentials:** hashed-at-rest storage and one-time display are implemented. Finish explicit sync-lock/idempotency regression coverage and ensure operators understand rollback revokes existing URLs.
3. **DNS-rebinding-resistant egress:** [x] `safeFetch.ts` resolves all A/AAAA answers, rejects any private/reserved result, pins the socket lookup to the validated address, preserves the original TLS SNI/Host and never follows redirects automatically. Applied to custom AI providers, Google Sheets exports, website checks, inbound calendar feeds, skill imports and web enrichment. Keep tests for every caller and revalidate redirects hop by hop.
4. **Social publishing and OAuth:** finish callback redirect/credential lifecycle review, approval-authority evidence under the single-owner model, and provider retry/idempotency guarantees.
5. **Chatbot and communications:** finish staff-send idempotency, provider response reconciliation, queue-worker trust and event-origin validation.
6. **Remaining read projections:** add final foreign-workspace negative tests for dashboard/notification projections and any specialized CRM joins not already covered by the linked integration suites.
7. **External fetch budgets:** finish per-domain resource budgets for extraction jobs and any remaining provider/page workers; the main user-supplied URL fetch paths now enforce byte/time caps and pinned DNS.
8. **Runtime parity:** verify method, body, CORS, authentication, rate-limit and sanitized-error behavior for every non-DB route in both Vercel and Express adapters.
9. **Release evidence:** close this issue only after the exact PR head passes PostgreSQL integration tests, migration up/down verification, unit/integration/E2E, typecheck/lint, CodeQL and Semgrep.

Do not introduce a new RBAC/team model as part of this work. The current platform is single-owner per workspace; actions that assign or approve remain limited to that owner until membership and roles are designed explicitly.
