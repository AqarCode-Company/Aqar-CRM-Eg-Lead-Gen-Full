# Business Rules Catalogue

- **Purpose:** One register of the invariants the product actually enforces, where each is enforced, and which ones are not enforced yet.
- **Source baseline:** Repository snapshot verified 2026-12-20 (no `.git`). Every rule below was read from source; line numbers are given where the enforcing code was read directly.
- **Status:** Current-state catalogue. It is not a specification of proposed workflow rules, and it does not authorize schema changes.
- **Related:** [Canonical Entity Registry](canonical-entity-registry.md), [Context Map](context-map.md), [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md), [Phase 0 Acceptance Report](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/blob/952f0bf7af2bccc85899823af8766c9d696db6b2/docs/reports/phase-0-acceptance-report.md).

## 1. Enforcement legend

| Code | Meaning |
|---|---|
| **DB** | PostgreSQL constraint (PK, unique, FK, CHECK, index) |
| **API** | Server handler in `api/_lib/` |
| **UI** | Client validation or affordance only — never sufficient alone |
| **TEST** | An automated test pins the rule |
| **OPEN** | Not enforced |

A rule is only *verified* when its enforcement layer was read and, where marked TEST, the test exists.

## 2. Identity and tenancy

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-01 | The workspace is the authenticated server identity (`AuthUser.uid`); a client-supplied workspace or owner value is never trusted. | API | `db.ts:349-379`, generic scope `db.ts:617-622,677-679,685-690` | Enforced |
| BR-02 | `workspace_id`/`owner_id` are immutable through generic writes; a caller may only send its own value. | API | `db.ts:1079-1095` | Enforced |
| BR-03 | An insert/upsert pins `workspace_id` to the caller and cannot update another tenant's row on id conflict. | API + DB | `db.ts:1123-1143` (`on conflict ... where ...workspace_id = excluded.workspace_id`) | Enforced |
| BR-04 | Id-scoped collections (`users`, `workspaces`) are self-only and cannot be deleted through generic writes. | API | `db.ts:1016-1024` | Enforced |
| BR-05 | A demo workspace is read-only for business data; the demo flag is server-controlled. | API | `db.ts:1005-1013,1084-1089` | Enforced |
| BR-06 | A verified email address is required for every Firebase identity. | API | `db.ts:365-371` | Enforced |
| BR-07 | API tokens may call only allow-listed actions and must hold the required scope; generic reads are limited to allow-listed collections. | API | `tokenAuth.ts:39-70,112-130` | Enforced (TEST: `tokenAuth.test.ts`) |
| BR-08 | An API token's raw secret is returned once; only its hash and prefix are stored. | API | `assistant.ts:1128-1137` | Enforced |
| BR-09 | API tokens cannot manage tokens, decide/apply proposals, or use chatbot administration. | API | `tokenAuth.ts:39-55`, `db.ts:2432,2593-2598` | Enforced |
| BR-10 | There is no multi-user workspace, membership or role model; one Firebase user owns one workspace. | DB | Migrations `0000`–`0029`; no membership table | **OPEN by design** (D-002) |

## 3. Generic data access and writes

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-11 | Table and column names resolve through server-owned allow-lists; values are parameterized. | API | `db.ts:119-154,397-415,466-529` | Enforced |
| BR-12 | Related-record ids written through the generic path must exist in the same workspace **for the relationships the allow-list covers** (`WRITE_RELATIONSHIPS`); competitor child tables are not in it. | API | `db.ts:741-772,774-999,1118` | Enforced for listed relationships (TEST: PostgreSQL regressions per backlog BE-05) |
| BR-13 | Business records use soft delete when the table supports it; generic hard delete is limited to `saved_views`. | API | `db.ts:161,1026-1069` | Enforced (TEST: PostgreSQL regressions per backlog BE-08) |
| B-14 | A update/delete through the generic path is scoped by `id` and `workspace_id` together. | API | `db.ts:1028-1057,1150-1162` | Enforced |
| BR-15 | Batches are transactional and capped at 500 operations. | API | `db.ts:705-722` | Enforced |

## 4. CRM and sales pipeline

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-16 | A company must reference an existing sector and country in the same workspace (checked on generic writes). | API | `db.ts:741-750` relationship rules | Enforced for the generic path |
| BR-17 | Region rows obey country/parent/workspace/level invariants, and an active child blocks parent deactivation. | API | `db.ts:767-770` + `validateWriteRelationships` | Enforced for the generic path |
| BR-18 | An opportunity's stage must belong to the opportunity's own sector and match its stage code, and the company must be an active same-workspace record. **Not checked:** that the opportunity's sector equals the company's sector. | API | `db.ts:752-756,981-998` | Partially enforced (sector-vs-company remains open) |
| BR-19 | A prospect stage change requires the stage to belong to the company's own sector, and company plus opportunity are written in one transaction. | API | `prospects.ts:307-346` | Enforced |
| BR-50 | A company counts as contacted when it has a finished or logged call, message or meeting, a last contact date, or a stage past `new`. Collecting its details does not count. Coverage of a place is contacted over all live, non-demo companies in it; the working target is 50%, then 100%. | API; the target in UI | `prospects.ts` `prospectsCoverage`; `scope.integration.test.ts` | Enforced |
| BR-51 | A client who was contacted and has not answered is due another attempt after 7 days. A round holds four attempts, one a day at most; after the fourth nothing is due until the owner starts another round or puts the client off. A reply or a meeting ends the round. A won, lost or deferred client, and an address that asked not to be written to, is never due. Nothing is sent by this rule. | API | `followups.ts`; `followups.integration.test.ts` | Enforced |
| BR-52 | A research project may name one market and one place, each from the same workspace. It is listed under them and under everything that contains them; a study of a whole country is not listed under one governorate. | API, database | `research.ts`, `scope.ts` `projectScopeClauses`; migration 0059; `research.integration.test.ts` | Enforced |
| BR-53 | A deal and a contact are in the market and the place of their company. A competitor is listed under a place when it works inside it, or when its recorded presence holds it: a presence with no region is the whole country. A competitor with no recorded presence is listed under its own country only. A competitor carries no market, so the market does not narrow competitors. | API | `scope.ts` `scopeClauses`, `competitorScopeClauses`; `scope.integration.test.ts` | Enforced |
| BR-54 | The parts of a place are ranked by an opportunity score out of 100: 60 for how many companies wait there against the busiest part, and 40 for the share that need a site. A part with nobody left to call scores 0, and parts already at half contacted come last. It compares the parts of one place only. Recorded competitors are shown beside it and are not in it, because none recorded may mean not studied. | API | `prospects.ts` `opportunityScore`, `prospectsCoverage`; `prospects.test.ts`, `scope.integration.test.ts` | Enforced |
| BR-55 | A research project that names a market or a place shows what the workspace holds on that choice today, counted when the page opens and never stored: clients, clients that need a site or were never checked, clients with no phone, competitors with no price, and prices or sources older than 90 days. It states nothing the records do not hold. | API | `research.ts` `researchBrief`; `research.integration.test.ts` | Enforced |
| BR-56 | A cited page, a competitor's newest price of a package or an evidence source, is opened again about once a day. Only the amounts of money and percentages it shows are compared, with those it showed when a person last looked. A difference marks the record until a person reviews it or the page goes back. No price is ever changed by it, a page that could not be read keeps its last state, and the page text is not stored. | API, database | `pageRereads.ts`; migration 0060; `pageRereads.integration.test.ts` | Enforced |
| BR-57 | A research project with a market is searched on the web the first time it is opened, then only when asked, at most four times a day in a workspace. Only the names of the market and the place are sent. Each page found waits as a proposal with its link and day until a person keeps it, which files it in the evidence library, or drops it, and a decided page is not proposed again for that market and place. | API | `webSearch.ts`; `webSearch.integration.test.ts` | Enforced |
| BR-58 | A market's systems are the rows its pains, needs and dated changes are filed under, and each names at most one published plan or add-on that delivers it. How many clients show a pain and how many competitors offer a system are counted from the records of the chosen market and place when the screen opens, never typed. A pain is recorded at a client only when it is a pain of that client's market, as suspected, confirmed or denied, with an audit entry for each answer. | API, database | `marketSystems.ts`; migration 0061; `marketSystems.integration.test.ts` | Enforced |
| BR-59 | Competitor prices are compared only within one unit (one time, monthly, yearly, per booking, share of booking) and one currency; a foreign price joins the Egyptian pound figures only with an exchange rate and its day. An offer is a price with the regular amount beside it. A market package costs less than its services one by one and never less than its floor, nor than the sum of their floors. One offer has a first and a last day, takes at most 20%, and never takes a package under its floor. Every package and offer saved writes an audit entry. | API, database | `marketPricing.ts`; migration 0062; `marketPricing.integration.test.ts` | Enforced |
| BR-60 | A proposal may be priced from one market package and one running offer. The server works out the discount from their records: the package saves the published price of its plan and add-ons minus the package price, and the offer takes its percentage or amount off the package price (or the plan price when there is no package). The quote's discount must be exactly that amount, so no manual discount goes on top. The proposal must carry every add-on of the package, cannot stay valid after the offer's last day, and the offer never takes the package under its floor. An offer that has ended, is for another package or market, or has reached its number of clients is refused at save, and checked again under a row lock at issue. | API, Commercial Hub | `proposalOffer.ts`; `commercialProposals.ts`; `ProposalComposer.tsx`; `proposalOffer.integration.test.ts`; `ProposalComposer.test.tsx` | Enforced |
| BR-61 | A proposal started from a client's record fills its first draft from the pains the client confirmed, never from suspected or denied ones: the largest plan among their services and every add-on the price list prices. The screen names the pains it came from and those with no published price. The client is named by its id only; Commercial Hub reads its name and pains, and the server refuses a company outside the workspace. | Commercial Hub, CRM & Sales | `fromPains.ts`; `ProposalsView.tsx`; `CompanyPainsCard.tsx`; `ProposalComposer.test.tsx`; `CompanyPainsCard.test.tsx` | Enforced |
| BR-62 | A proposal and a delivery project are in the market and the place of their client; one with no client has neither, so it is listed only when the whole workspace is read. An idea is in a market when it is filed under it or its client is, and in a place only through its client. Under a market or place with nothing in it, the list says so and offers to show everything. | API, Commercial Hub, Delivery & Success, Venture Studio | `commercialProposals.ts`, `delivery.ts`, `ideas.ts` with `scope.ts`; `proposalOffer.integration.test.ts`, `delivery.integration.test.ts`, `ideas.integration.test.ts` | Enforced |
| BR-63 | The name of a proposal, a delivery project, a competitor or an idea shown outside its own screen opens a summary on hover or keyboard focus (never on touch) and links to the record in the application that owns it. The summary is read by `record-card` inside the reader's workspace, writes nothing, and leaves out facts that are empty. Only one summary card, client or record, is open at a time. | API, every application | `recordCard.ts`; `RecordName.tsx`, `useHoverCard.ts` in `@aqar/ui/shell`; `recordCard.integration.test.ts`; `RecordName.test.tsx` | Enforced |
| BR-64 | The competitor overview and the market insights follow the header: the place narrows the competitors and the findings about them (BR-53), the market narrows the needs and pains filed under it, and competitors by the markets they work in (BR-71). Evidence sources carry neither, so the evidence library is not narrowed; each record it cites is. | API, Market Research | `db.ts` `scopedStatement`, `runCompetitorOverview`, `runMarketInsights`; `scope.integration.test.ts` | Enforced |
| BR-65 | A market pain is sized by what clients said once three or more answered: its impact stays the estimate and its spread becomes 1 plus 4 times the share who confirmed it; the estimate is kept beside it. A pain that no service of ours answers (no system, or a system with no plan or add-on) can be turned into one Venture Studio idea, filed under the pain's market with origin `research_finding`; asking again returns the same idea. | API, Market Research | `marketSystems.ts` `answeredSize`, `painIdea`; `marketSystems.integration.test.ts`; `SystemsMap.test.tsx` | Enforced |
| BR-66 | The systems map names where to start in the market: up to three parts of the place in force, in the order and with the score the CRM coverage card uses, leaving out parts already half reached, parts with nobody ready to call and places only typed as text. Each opens the CRM prospects for that market and part; the coverage itself is counted only by `prospects-coverage`. | Market Research, CRM & Sales | `SystemsMapView.tsx` `startParts`; `SystemsMap.test.tsx` | Enforced |
| BR-67 | A recorded competitor can be corrected from its record: names, type, classification, active or watched, city, website, positioning and notes. Only the fields that changed are saved, with their values before in the audit record, and an unchanged form cannot be saved. Archiving stays on the directory behind its own confirmation. | Market Research | `CompetitorFormDialog.tsx` `competitorChanges`; `CompetitorDetail.test.tsx` | Enforced |
| BR-68 | Campaigns follow the header. The list shows the campaigns that reach at least one company in the market and place, with an empty state that offers all of them. A new campaign draws its audience from the header's market and place and stores them in its profile. A saved draft reopens against the audience it was drawn from, so none of its targets drop out, and it changes only when the owner presses "draw it from the header instead". Drafts saved before this have none, which means every market and place. | API, Growth & Operations | `campaigns.ts` `campaignSignals`, `listCampaigns`; `scope.integration.test.ts`; `CampaignsView.scope.test.tsx`; `campaignDraft.test.ts` | Enforced |
| BR-69 | Opportunity discovery follows the header as the ideas list does (BR-62): it reads the validated ideas of the market and place, and when none is there it offers all of them. The operations reports (audit log, outgoing messages, API document) stay workspace-wide, because a queue or an audit trail read for one market would hide work that is stuck elsewhere. | Venture Studio, Growth & Operations | `OpportunityDiscoveryView.tsx`; `OpportunityDiscovery.test.tsx` | Enforced |
| BR-70 | A delivery project inherits what it delivers from its client's proposal: the accepted one, or else the newest issued one, said as such. Its systems are the market systems that the proposal's plan and add-ons are the service for, in the client's own market. Nothing is stored, so a revised proposal is read again. One press adds each system as an acceptance criterion, "working and handed over", skipping any the project already holds. | API, Delivery & Success | `delivery.ts` `projectDelivers`; `delivery.integration.test.ts`; `ProjectDelivers.test.tsx` | Enforced |
| BR-71 | A competitor works in the markets recorded for it (migration 0063), set from its record's edit form as one whole set, with an audit entry of the set before and after. The header's market narrows the directory, the overview and the insights to competitors filed at that market, under it, or at a business or niche that holds it. A competitor with no market recorded is listed under every market, because nothing says it is not there. A market of another workspace is refused. | API, Market Research | `scope.ts` `competitorScopeClauses`; `competitorMarkets.ts`; `scope.integration.test.ts`; `CompetitorDetail.test.tsx`; `CompetitorsDirectory.test.tsx` | Enforced |
| BR-72 | A solution brief can name the market system it builds (migration 0063), picked on the brief from the market map of every market, or none. A system of another workspace is refused; a system that is removed leaves the brief with no link. The brief shows the system by name with a way to the map, and the map counts the briefs building each system, archived ones left out. A failed read of the map keeps the stored link on the list, so a save never drops it. | API, Solution Studio, Market Research | `solutions.ts`; `marketSystems.ts`; `solutions.integration.test.ts`; `SolutionDetail.system.test.tsx` | Enforced |
| BR-73 | What is filed under a niche or a business holds for every type inside it. Choosing a type shows its own systems, pains, needs, changes, packages and offers plus those of the niche and business above it; another market's stay out. An offer filed under a niche can be used on a package of a type inside it, and an offer of another market is refused. A delivery project takes systems filed under its client's type or the niche above it. | API, Market Research, Commercial Hub, Delivery & Success | `scope.ts` (`marketAppliesClause`); `marketSystems.ts`; `marketPricing.ts`; `proposalOffer.ts`; `delivery.ts`; `marketSystems.integration.test.ts`; `proposalOffer.integration.test.ts` | Enforced |
| BR-74 | The market and the place picked in the header follow the person into every CRM & Sales screen. The dashboard figures (clients, website states, regions, deals, top deals, due and recent activities) and the activities and follow-up lists count only clients inside them, by the client of each deal or activity; imports and the audit trail stay workspace-wide. A new client and a quick add start on the first type inside the market and on the picked country, governorate and city, and offer only the types inside the market; an edited client keeps its own type in the list. A competitor added while a market is picked is recorded as working in it, and Market intelligence shows the needs, pains and findings of the picked market and place (a detected finding is still checked against every market, so it is never recorded twice). Nothing is picked: everything is listed. | API, CRM & Sales, Market Research | `db.ts` (`runDashboard`, `runActivitiesList`); `crmService.ts`; `scopeDefaults.ts`; `CompetitorsView.tsx`; `MarketIntelligenceView.tsx`; `activitiesScope.integration.test.ts`; `scopeDefaults.test.ts` | Enforced |
| BR-75 | A client's website is checked only on the owner's request, from the address on the client's record in the caller's workspace, never from an address sent with the request. Every redirect hop must resolve to a public address on port 80 or 443, at most four hops, ten seconds and 600 KB. The first page is read by fixed patterns, nothing in it runs or is stored. The score out of 100 is the share of safety and design checks passed; booking and contact checks are listed apart and ordered first among the fixes. A "Book now" that leads to Booking.com is not direct booking, and a WhatsApp share link is not a contact link. | API, CRM & Sales | `websiteCheck.ts`; `WebsiteCheckCard.tsx`; `websiteCheck.test.ts`; `WebsiteCheckCard.test.tsx` | Enforced |
| BR-20 | Opportunity status is one of `open`, `won`, `lost`, `deferred`; pipeline stages carry an outcome type. | DB/UI | `0000_base_schema.sql:247`, `apps/growth-operations/features/crm/types.ts:4` | Partially — status is free text at DB level |

## 5. Campaigns and communications

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-21 | A campaign can be approved only from `draft`, and approval is a conditional update. | API | `campaigns.ts:415-416` | Enforced |
| BR-22 | Campaign targets must be active companies (and contacts) in the caller's workspace. | API | `campaigns.ts:184-203,381-412` | Enforced |
| BR-23 | A campaign can be saved only while it is `draft` (the upsert is guarded). | API | `campaigns.ts:212` | Enforced |
| BR-24 | Outbox rows are claimed atomically (`queued` → `claimed`) with `for update skip locked`, and terminal results require the claim. | API | `comms.ts:203-209,250-295` | Enforced (TEST: PR #155 regressions) |
| BR-25 | A bounce or complaint **recorded through `comms-results`** pauses a running campaign; the Resend webhook only logs the event and does not call that path. | API | `comms.ts:312-313,345-346`; `webhooks.ts:127-141` | Enforced on the results path only |

## 6. Social, channels and chatbot

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-26 | A social post can be scheduled only when approved. The scheduled/cron path publishes only due posts; the manual `social-publish` action may publish an approved post before its due time (`dueOnly = false`). | API | `social.ts:603-604`, `socialPublish.ts:184-191,276-301` | Enforced with distinct manual/scheduled semantics |
| BR-27 | Publishing claims the row atomically (`scheduled` → `publishing`) with row-version concurrency; success/failure updates require the claim. The claim state is only schema-valid after migration 0033. An interrupted publish is reported for reconciliation when the provider outcome is distinguishable; a fetch that fails after provider acceptance may look like an ordinary failure. | API | `socialPublish.ts:184-191,255-268`; `0033_social_post_publishing_status.sql` | Enforced (TEST: `socialPublish.test.ts`, `socialPostTransitions.test.ts`; schema covered by `socialPostStatus.postgres.test.ts`) |
| BR-28 | A publish is never retried blindly. When the provider's response was received but the local record was not updated, the row is reported for reconciliation. When the request failed before any response arrived, it is recorded as `failed` and is not retried automatically, because that outcome cannot be told apart from an ordinary failure (see BR-27). | API | `socialPublish.ts:269-271` | Enforced |
| BR-29 | Calendar month generation is unique per month (409 on duplicate). | API | `social.ts:166-183` | Enforced |
| BR-30 | Editing a post is blocked while it is publishing/published and uses `xmin` optimistic concurrency. | API | `social.ts:435-495` | Enforced |
| BR-31 | Inbound webhooks are verified before their payload is read (Meta HMAC-SHA256, Resend Svix, Telegram secret hash). | API | `socialWebhooks.ts:203-209`; `webhooks.ts:92-116`; `telegramChatbot.ts:85-92` | Enforced (TEST: webhook tests exist) |
| BR-32 | OAuth state is signed, expiring, workspace-bound, and consumed exactly once. | API + DB | `socialAccounts.ts:285-362`; `socialWebhooks.ts:44-75`; `social_oauth_states` (0026) | Enforced (TEST: replay/future-state tests per backlog) |
| BR-33 | Channel-account onboarding moves `pending` → `connected` only when the stored onboarding state and webhook hash match. | API | `telegramChatbot.ts:98-100`; `metaChatbotChannel.ts:57-59`; `channels.ts:147-149` | Enforced |
| BR-34 | Chatbot outbound delivery is claimed (`pending` → `uncertain`) before the provider call; a replay never re-sends an ambiguous request. | API | `chatbotRuntime.ts:117-153` | Enforced |
| BR-35 | A social reply send is claimed (`approved`) before the provider call, the provider call is bounded, and success/failure are written back only under that claim. | API | `socialInbox.ts` `sendReply`; PostgreSQL regressions in `socialInbox.integration.test.ts` | Enforced (D-005); PG regressions pending CI |
| BR-36 | Content generation has no claim on pending posts. | — | `social.ts:249-258` | **OPEN** (P0-F-20) |

## 7. Assistant and proposals

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-37 | The assistant can only propose changes; applying is a separate signed-in owner action. | API | `assistantTools.ts:4-6,249`; `proposalApply.ts` | Enforced |
| BR-38 | A proposal must be `approved` and is locked `for update` before applying; an already-applied proposal is idempotent. | API | `proposalApply.ts:268-293` | Enforced (TEST: `proposalApply.test.ts`, integration) |
| BR-39 | Applying writes exactly one company update plus at most one audit row, only with owner-approved values. | API | `proposalApply.ts:164-229` | Enforced |
| BR-40 | `serverOnly` tools are hidden from the model but not rejected at proposal ingestion. | — | `assistantTools.ts:219-242`; `assistant.ts:984,1071` | **OPEN** (P0-F-25) |
| BR-41 | A proposal's company id is not checked against the workspace at creation, and provenance can reference a foreign id. | — | `proposalApply.ts:305-339`; migration 0006 | **OPEN** (P0-F-26) |
| BR-42 | Assistant chat/evaluation have no enforced quota. | — | `assistant.ts:48,192,763` | **OPEN** (P0-F-28) |

## 8. Commercial configuration

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-43 | Website pricing/add-ons are global and writable only by allow-listed admin UIDs with verified email; API tokens are refused. | API | `websitePricing.ts:27-31,44-53` | Enforced |
| BR-44 | Public pricing reads expose only public-safe fields. | API | `db.ts:2368-2376`; `websitePricing.ts` | Enforced |

## 9. Operations and migration

| ID | Rule | Enforced by | Evidence | Status |
|---|---|---|---|---|
| BR-45 | Cron endpoints require `Authorization: Bearer CRON_SECRET` and fail closed when it is unset. | API | `socialCron.ts:26-42`; `channels/feed.ts:78-89` | Enforced (query credentials rejected) |
| BR-46 | `db:migrate` is the canonical migration path; `db/apply` is a legacy snapshot. | Ops | `docs/database/relational-ownership-and-integrity-map.md` §6 | **Proposed** (D-004), not enforced |
| BR-47 | Expensive `/api/db/*` actions are limited per workspace, and a limiter-store failure fails closed. | API | `db.ts` `DB_ACTION_RATE_LIMITS`; migration 0032 | Enforced (D-006) |
| BR-49 | The assistant context carries contact names only - never email, phone or job title. | API | `assistant.ts` `jobContext` | Enforced (D-007) |
| BR-48 | Caller-supplied writes never rewrite a row's workspace from `excluded`; a conflict either updates within the same tenant or does nothing. System repairs may realign a child row to its verified parent (channel feed nights). | API | `db.ts:1131-1143`; `channelFeeds.ts` (repair covered by `dbTenantBoundary`) | Enforced |

## 10. Rules that must not be invented

These were explicitly rejected as duplicates:

- A second `Client` or `Organization` table (BR: Company is canonical).
- Reusing `pipeline_stages` as the universal workflow state machine.
- Treating `assistant_proposals` as the commercial proposal.
- Treating `market_needs`/`market_pains`/`competitor_findings` as evidence sources.

## 11. Change control

1. Every new rule gets an ID, an enforcement layer and a test.
2. A rule that exists only in the UI is recorded as UI-only, never as enforced.
3. Removing or weakening a rule requires an approved decision in the [Decision Log](../decisions/decision-log.md) and a regression test update.
4. Open rules are not fixed by documentation; they close only with code and evidence.
