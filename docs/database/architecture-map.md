# Database Architecture Map (Verified)

- **Status:** Phase 1 deliverable, verified against `main` at `f2ceb19`.
- **Purpose:** the map an agent needs before touching the database. Every claim names the file that proves it. Where a claim is inferred rather than read, it says so.
- **Companion document:** [schema-inventory.md](schema-inventory.md), generated from a replay of every migration.

## 1. Layers

```
browser (React 19, Next.js)
  apps/*/features/**/*Service.ts     ← service layer, keeps the Firestore call shape
  packages/api-client/src/index.ts   ← translates collection/doc/query calls into POST /api/db/<action>
        │  Authorization: Bearer <Firebase ID token>   or   aqc_<token>
        ▼
api/db/[action].ts (Vercel)   |   server.ts (Express)
        ▼
api/_lib/db.ts  handleDbAction(action, body, headers)
  authenticateRequest → AuthUser { uid, email }
  authorizeToken (aqc_ tokens: action + collection allow-list, scopes)
  switch (action) → generic CRUD | specialized handler in another api/_lib module
        ▼
pg Pool (max 4) → PostgreSQL / Neon → schema crm
```

The browser never holds a database connection (`README.md` line 12). Both adapters call the same `handleDbAction`, so behaviour cannot drift between Express and Vercel (`api/_lib/db.ts` header).

## 2. Identity and tenant chain

| Step | Mechanism | Source |
| --- | --- | --- |
| Identity | Firebase ID token verified with Google, cached up to 5 minutes or the token's signed expiry; `email_verified` required | `api/_lib/db.ts` `verifyIdToken`, `firebaseTokenCache.ts` |
| Machine identity | `aqc_` token hashed and looked up in `crm.api_tokens`, bound to its workspace, limited by action/collection allow-list and scopes | `api/_lib/tokenAuth.ts` |
| Tenant identity | `AuthUser.uid` **is** `workspace_id`. There is no membership table and no role table. | `api/_lib/db.ts`; live catalog: no `workspace_members` |
| Workspace provisioning | `ensureWorkspace` upserts `crm.users` and `crm.workspaces` in one statement, on write/bootstrap paths only | `api/_lib/db.ts` `ensureWorkspace` |
| Tenant enforcement | Every generic statement carries `workspace_id = $1`; ownership fields are server-owned; ID-scoped collections are self-only | `api/_lib/db.ts` `executeWriteOps` |
| Demo workspace | `crm.workspaces.is_demo` makes writes fail with `DEMO_READ_ONLY` at the executor; the flag itself is server-controlled | `api/_lib/db.ts`; migration `0015`, `0019` |

**Consequence for any new table:** a table without `workspace_id` has no tenant boundary and can only be justified as a global table with admin-only writers, the way `crm.website_pricing_*` is.

## 3. Action surface

The actions are listed in `api/_lib/dbActions.ts`, dispatched by the switch in `api/_lib/db.ts`, and kept honest by `dbActions.test.ts` (it fails when the list and the switch disagree). Groups:

| Group | Examples | Where the SQL lives |
| --- | --- | --- |
| Generic CRUD | `query`, `get`, `count`, `write` | `db.ts` |
| CRM pages and boards | `companies-page`, `contacts-page`, `board`, `dashboard`, `global-search`, `notifications` | `db.ts` |
| Competitor intelligence | `competitor-overview`, `competitors-page`, `competitor-detail`, `competitor-compare`, `market-insights`, `competitor-capability-coverage` | `db.ts` (`COMPETITOR_SQL`) |
| Assistant | `assistant-*`, `proposal-*`, `skill-*`, `eval-*` | `assistant.ts`, `assistantSkills.ts`, `assistantEval.ts`, `proposalApply.ts` |
| Campaigns and comms | `campaign-*`, `comms-*`, `templates-*` | `campaigns.ts`, `comms.ts`, `messageTemplates.ts` |
| Jobs and imports | `job-*`, `import-*`, `prospects-*` | `jobs.ts`, `prospects.ts` |
| Social | `social-*` | `social.ts`, `socialAccounts.ts`, `socialInbox.ts`, `socialPublish.ts` |
| Channels and chatbot | `channel-*`, `chatbot-*`, `whatsapp-*`, `telegram-*` | `channels.ts`, `channelInbound.ts`, `channelFeeds.ts`, `chatbotAdmin.ts`, `chatbotRuntime.ts` |
| Website pricing and addons | `website-pricing-*`, `website-addons-*` | `websitePricing.ts`, `websiteAddons.ts` |
| Work matching | `work-*` | `workMatching.ts` |

## 4. Table ownership by module

Measured by scanning every non-test file in `api/_lib/` for `crm.<table>` references. A table appearing in two modules means two code paths can write it, and both must be reviewed for a change.

| Module | Tables it names |
| --- | --- |
| `ideas.ts` (4) | `ideas`, `audit_logs`, `companies`, `sectors`, `opportunities` |
| `workflows.ts` (9) | `workflow_templates`, `workflow_template_versions`, `workflow_stage_definitions`, `workflow_transition_rules`, `workflow_instances`, `workflow_stage_runs`, `workflow_assignments`, `workflow_approvals`, `workflow_events` |
| `db.ts` (27) | `activities`, `api_rate_limits`, `audit_logs`, `companies`, `competitor_*` (8), `contacts`, `countries`, `evidence_sources`, `import_*`, `mapping_templates`, `opportunities`, `pipeline_stages`, `regions`, `saved_views`, `sectors`, `sources`, `tags`, `users`, `workspaces` |
| `workflows.ts` (9) | `workflow_templates`, `workflow_template_versions`, `workflow_stage_definitions`, `workflow_transition_rules`, `workflow_instances`, `workflow_stage_runs`, `workflow_assignments`, `workflow_approvals`, `workflow_events` |
| `socialInbox.ts` (12) | `assistant_providers`, `assistant_settings`, `channel_handoffs`, `comms_outbox`, `companies`, `inbox_items` (view), `social_accounts`, `social_ad_reads`, `social_metrics`, `social_posts`, `social_replies` |
| `chatbotAdmin.ts` (9) | `channel_accounts`, `channel_conversations`, `channel_handoffs`, `channel_messages`, `chatbot_answers`, `chatbot_decisions`, `chatbot_staff_sends`, `chatbots`, `social_accounts` |
| `campaigns.ts` (8) | `campaign_steps`, `campaign_targets`, `campaigns`, `companies`, `competitor_pricing_observations`, `competitors`, `contacts`, `icp_profiles` |
| `assistant.ts` (8) | `api_tokens`, `assistant_messages`, `assistant_proposals`, `assistant_providers`, `assistant_settings`, `companies`, `contacts`, `opportunities` |
| `chatbotRuntime.ts` (7) | `channel_accounts`, `channel_conversations`, `channel_handoffs`, `channel_messages`, `chatbot_answers`, `chatbot_decisions`, `chatbots` |
| `comms.ts` (7) | `campaigns`, `comms_events`, `comms_outbox`, `companies`, `contacts`, `email_domain_state`, `email_suppressions` |
| `social.ts` (6) | `assistant_providers`, `assistant_settings`, `companies`, `social_accounts`, `social_calendars`, `social_posts` |
| `socialAccounts.ts` (5) | `companies`, `social_accounts`, `social_oauth_states`, `social_posts`, `social_replies` |
| `prospects.ts` (5) | `companies`, `opportunities`, `pipeline_stages`, `regions`, `sources` |
| `assistantEval.ts` (4) | `assistant_eval_runs`, `assistant_skill_runs`, `assistant_skill_versions`, `assistant_skills` |
| `channelFeeds.ts` (4) | `channel_feed_nights`, `channel_feeds`, `companies`, `workspaces` |
| `jobs.ts` (3) | `companies`, `job_items`, `jobs` |
| `channelInbound.ts` (3) | `channel_conversations`, `channel_messages`, `chatbot_decisions` |
| `workMatching.ts` (3) | `skill_profiles`, `work_posts`, `workspaces` |
| `assistantSkills.ts` (3) | `assistant_eval_runs`, `assistant_skill_versions`, `assistant_skills` |
| Two-table modules | `socialPublish.ts`, `telegramChatbot.ts`, `proposalApply.ts`, `websiteAddons.ts`, `metaChatbotChannel.ts`, `whatsappOnboarding.ts`, `channels.ts`, `websitePricing.ts`, `socialWebhooks.ts`, `messageTemplates.ts` |
| One-table modules | `goldenCases.ts` (`attachments`), `tokenAuth.ts` (`api_tokens`), `chatbotTransport.ts` (`social_accounts`) |

**Read this as:** `companies`, `workspaces`, `social_accounts`, `channel_accounts` and `assistant_settings` are touched from many modules. A change to one of them is a cross-module change.

## 5. Generic writes versus specialized handlers

| Path | What it may do | Enforcement |
| --- | --- | --- |
| Generic `write` | Create/update/soft-delete through the collection allow-list, with relationship validation and audit | `executeWriteOps`, `validateWriteRelationships`, `recordGenericLifecycleAudit` |
| Specialized actions | Their own SQL, their own transactions, their own authorization | Each module; reviewed per action in `docs/security/action-level-authorization-matrix.md` |
| Cron and webhooks | `api/cron/*`, `api/webhooks/*` with header or signature auth | `CRON_SECRET`, Meta HMAC |

The generic path is the most-reviewed and most-constrained; a specialized handler that duplicates generic behaviour is a defect, not a convenience.

Rules the generic path holds, which a new write path has to match:

- Table names come from the `COLLECTIONS` allow-list and columns from the live catalog. An unknown field is a 400, not a silent drop. Values are always bound.
- `workspace_id`, `owner_id` and `ownerId` are refused unless they equal the signed-in user, and are never persisted from the request.
- An upsert carries `where <table>.workspace_id = excluded.workspace_id`. No row returned is a 409, so another tenant's row cannot be adopted.
- Referenced ids are resolved inside the workspace with `FOR SHARE` before the write.
- Tables with `is_deleted` are soft-deleted; only `saved_views` is hard-deleted; the rest answer `LIFECYCLE_DELETE_REQUIRES_HANDLER`. Each path writes an audit row.
- The demo workspace is refused at the executor. Paging is by keyset with `id DESC` as the tie-breaker. Rate limiting fails closed when its table is missing.

## 6. Migration topology

| Fact | Value |
| --- | --- |
| Files | One up and one down file per version, four-digit prefix, snake_case description. The range is in [overview.md](overview.md) |
| Ledger | `crm.schema_migrations(version, applied_at, note)` |
| Runner | One transaction per file, ledger insert in the same transaction, `pg_advisory_xact_lock(811194, 1)`, version re-check after the lock |
| Base | `0000` is a `pg_dump` reconstruction wrapped in a no-op guard when `crm.companies` exists; its down file refuses while rows exist, then drops `crm` |
| Workspace-qualified FK pattern | `0025`–`0029` add composite `(workspace_id, id)` foreign keys as `NOT VALID`; `0030` validates all fifteen after the historical rows were proven clean |
| Ordering rule | Strictly lexical by file name; the runner sorts, it does not read a manifest |
| Down migrations | Never applied by the runner. Destructive. Disposable databases only |
| Production apply | Manual workflow, `main` only, host-pinned, `APPLY` confirmation, one concurrency group |
| Snapshot | `db/schema.sql` (34 tables) is not the schema; CI never applies it |

## 7. Test topology

| Layer | Where | Needs a database |
| --- | --- | --- |
| Unit and contract | 66 `*.test.ts` under `api/_lib/`, `tests/*.test.ts` | No |
| Integration | 21 `*.integration.test.ts` under `api/_lib/` | Yes (`DATABASE_URL`, gated on `TEST_DATABASE_URL`) |
| Tenant boundary | `tests/integration/dbTenantBoundary.postgres.test.ts`, 33 cases, isolated `security_test` database | Yes (`TENANT_BOUNDARY_TEST_DATABASE_URL`) |
| Migration replay | `scripts/verify-migrations-dry-run.mjs` against a fresh database | Yes |
| Integrity audit | `scripts/audit-tenant-integrity.mjs`, read-only | Yes |
| End to end | `e2e/next/specs/*.e2e.mjs` | Yes, through the applications |
| Green-run guard | `scripts/assert-db-suites.mjs` fails CI when integration suites skipped | Reads the vitest report |

A suite that skips itself because the database variables are missing is the failure mode this repository already built a guard against. Any new database test must be visible to `assert-db-suites.mjs`.

## 8. Operational surfaces

| Surface | Where |
| --- | --- |
| Metrics | `api/_lib/metrics.ts` → `crm_api_requests_total`, `crm_api_duration_seconds`, `crm_db_errors_total`; alert definitions in `ops/alerts.json`, checked by `scripts/check-alerts.mjs` |
| Pool behaviour | `max: 4`, idle 30s, connect timeout 10s, `error` listener counts and logs; a dead idle client is replaced, the process does not die |
| Rate limiting | `crm.api_rate_limits`, fixed window, fails closed when the table is missing |
| Backup | `docs/database/backup-restore.md`; the proof is `scripts/backup-restore-drill.mjs`, which restores into an empty database on another server and compares counts and rows |
| Audit | `crm.audit_logs`, written by the generic lifecycle paths |
| Local stack | `scripts/rig-up.sh` (embedded PostgreSQL, auth emulator, seeded workspace) |

## 9. Where the answers live

| Question | Authoritative source |
| --- | --- |
| What tables and columns exist? | `db/migrations/**` (and a replay, not `db/schema.sql`) |
| Who owns a concept? | `docs/architecture/domain-ownership-matrix.md` |
| Is this relationship enforced by the database? | live catalog; `docs/database/relational-ownership-and-integrity-map.md` |
| Which relationships does the generic write path validate? | `api/_lib/db.ts` `WRITE_RELATIONSHIPS`; `docs/security/generic-write-relationship-integrity.md` |
| What may the generic write path delete? | `docs/security/generic-delete-lifecycle-policy.md`; `GENERIC_HARD_DELETE_TABLES` |
| Which action needs which authorization? | `docs/security/action-level-authorization-matrix.md`; `api/_lib/tokenAuth.ts` |
| How is a migration applied in production? | `.github/workflows/db-migrations.yml`; `scripts/apply-migrations.mjs` |
| How is the database restored? | `docs/database/backup-restore.md`; `scripts/backup-restore-drill.mjs` |
| What is measured? | `docs/deployment/observability.md`; `ops/alerts.json` |
| How do I run the database locally? | `docs/development/dev-rig.md`; `scripts/rig-up.sh` |

## 10. What the architecture does **not** have

Recorded so no skill invents it:

- No row-level security policies. Isolation is application-enforced plus composite foreign keys.
- No database roles per tenant, no per-request role switch, one `DATABASE_URL` with full rights.
- No triggers and no stored functions. Workflow definition immutability is enforced through the authenticated workflow API, with published-version writes absent from its action surface.
- No ORM, no migrations framework, no schema versioning beyond the ledger.
- No membership or role table; the workspace owner is the only principal.
- No partitioning, no materialised views (one ordinary view, `crm.inbox_items`).
- No retry/backoff around database calls; the pool error listener degrades instead.
