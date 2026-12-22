# Database Documentation Register

- **Status:** Phase 0 deliverable, verified against `main` at `f2ceb19`. Phase 4 consolidates from this register; nothing is moved or deleted in Phase 0.
- **Scope:** every Markdown file in the repository that states something about the database, its schema, its migrations, tenant isolation, persistence, backup or recovery. Files with no database content are listed once at the end as out of scope.
- **Method:** each file was opened and read; claims that could be checked against the code were checked against `db/migrations/**`, `db/schema.sql`, `api/_lib/db.ts`, `scripts/**`, `.github/workflows/**` and a disposable replay of the migration chain. `node scripts/check-docs.mjs` reports `docs: clean (122 markdown files checked)` at this baseline, so no link in the set below is broken.

## Later corrections (2026-12-22)

The body below is the Phase 0 record at `f2ceb19` and is left as written, because it is the evidence of what the documentation looked like then. These rows are false today, and the current truth lives in the canonical documents named here rather than in this register:

- **Migration range.** The chain runs `0000`-`0036` with 37 up files and a paired down file each. Rows describing `0000`-`0030`, `0000`-`0027` or "31 migrations" (the overview row, the inventory row, the `docs/README.md` and `README.md` rows, and the duplicate pair at the end) are historical. `docs/database/overview.md` and `docs/database/migration-object-inventory.md` carry the current range.
- **Object inventory.** It is no longer OUTDATED: it covers `0000`-`0036` and 89 tables. Its range and table count, and the same numbers in the README, `CONTRIBUTING.md`, the canonical entity registry and both languages of the `database-migrations` skill, are checked against the tree by `scripts/check-db-counts.mjs`, which CI runs before install.
- **Package manager.** pnpm, not Bun: `packageManager` pins `pnpm@12.23.0`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` are the workspace files, and every script runs as `pnpm run <script>`.
- **Triggers and functions.** Still none in `crm`. Migration `0036` adds nine workflow tables and no trigger, and the immutability those tables need is held by a source-shape test rather than by the database.
- **Still accurate.** The ownership and integrity analysis, the migration policy, the domain ownership matrix and the conflict register are unchanged in substance; their Phase 4 scope notes already say which migration range they were written against.

## Status vocabulary

| Status | Meaning |
| --- | --- |
| CANONICAL | Current and authoritative for the question it answers |
| REFERENCE | Useful supporting technical information, not the authority |
| HISTORICAL | Retained for decision history |
| DUPLICATE | Substantially repeats another document |
| OUTDATED | Superseded by verified current implementation |
| CONFLICTING | Contradicts current architecture or implementation |
| NEEDS_VERIFICATION | Cannot yet be proven accurate |
| OBSOLETE | No longer useful and safe to remove |

## 1. Database core

| Path | Purpose | Summary | Verification | Status | Action | Removal risk |
| --- | --- | --- | --- | --- | --- | --- |
| `docs/database/overview.md` | Entry document for the database | Engine, access path, parameterisation, migration list `0000`–`0030`, four `db:*` commands, link to backup doc | Migration list matches the tree; the command block uses `npm run` while CI uses `bun run`; 50 lines cannot carry the engineering rules | CANONICAL (thin) | Keep as the pointer; move its substance into the engineering guide in Phase 4 | High — linked from `README.md` line 192 |
| `docs/database/relational-ownership-and-integrity-map.md` | Ownership and relational integrity analysis | Tenant root, which relationships are DB-enforced, which are application-enforced, per-domain audit, the "valid FK can still cross workspaces" finding | Accurate in method and findings; **stale in numbers**: says 78 tables, scope ends at `0024`. Verified: 79 tables + 1 view, 138 FKs, 21 of them workspace-qualified composites, `0025`–`0030` now enforce what the document lists as gaps | NEEDS_VERIFICATION (content sound, counts stale) | Keep as the canonical integrity map; refresh against `0030` in Phase 4, preserving its findings as history | High — cited by `AGENTS.md` line 6, `docs/agents/domain.md`, `docs/archive/firestore-security-spec-phase-0.md` |
| `docs/database/migration-object-inventory.md` | DDL object inventory | `CREATE TABLE` / `ALTER TABLE` / `CREATE INDEX` names for `0000`–`0027` | Baseline "after PR #143, `0000`–`0027`"; `0028`, `0029`, `0030` are absent | OUTDATED | Regenerate or fold into the schema inventory in Phase 4; keep the old one as history | Low — no inbound links found |
| `docs/architecture/migration-compatibility-strategy.md` | Migration policy | Additive rollout, expand-and-contract, dual-write and cutover gates, backfill rules, validation checklist, data safety | Policy is sound and stricter than anything in a skill; range corrected to `0000`–`0030` in Phase 4; now cited from the `database-migrations` skill | CANONICAL (policy) | Keep; the procedure lives in the skill, the policy here | Medium |
| `docs/architecture/domain-ownership-matrix.md` | Which table owns which concept | Per-domain canonical storage, existing API evidence, direction; ownership rules 1–6 | Matches the schema for every row checked; baseline `23d1d6a` | CANONICAL | Keep; cite from the schema-design skill | Medium |
| `docs/architecture/target-state-logical-erd.md` | Proposed entities | Verified existing entities vs proposed ones, explicitly non-executable | Its "verified existing" list is a subset of the 79 tables; the proposed list is unbuilt | REFERENCE | Keep as the proposal register; do not treat as schema | Low |
| `docs/architecture/conflict-duplication-register.md` | Candidate conflicts | UBP-001…007 including UBP-006 (base schema replay and ledger behaviour) and UBP-007 (shared `db.ts` authorization) | UBP-006 is now answered by the replay evidence in `discovery.md`; UBP-007 is addressed per-action by the action catalogue | REFERENCE | Keep; mark UBP-006 answered in Phase 4 | Low |
| `docs/database/backup-restore.md` | Backup and restore policy | The drill script, why the restore target must be empty, why a Neon branch is not a restore proof, timings | Script exists and matches the description; no RPO/RTO stated | CANONICAL (operations) | Keep; add objectives in Phase 4 only if the user supplies them | High — linked from `README.md` and `docs/database/overview.md` |
| `docs/development/dev-rig.md` | Local stack | One command, embedded PostgreSQL from npm, auth emulator, seeded workspace, sign-in, how to shoot a screen | Matches `scripts/rig-up.sh` line for line | CANONICAL (development) | Keep; cite from the testing skill | Medium |
| `docs/development/setup.md` | Developer setup | Prerequisites, install, local server, `DATABASE_URL`, troubleshooting | Matches `package.json` and `.env.example` | CANONICAL | Keep | Medium |
| `docs/deployment/observability.md` | Metrics and alerting | `crm_api_requests_total`, `crm_api_duration_seconds`, bounded labels, readiness, `ops/alerts.json` | Matches `api/_lib/metrics.ts` and `scripts/check-alerts.mjs`; includes `crm_db_errors_total` | CANONICAL | Keep; cite from the operations skill | Medium |
| `docs/deployment/overview.md` | Deployment | Express vs Vercel, CI workflows, health checks | Not re-verified line by line in Phase 0 | REFERENCE | Verify in Phase 4 | Low |
| `docs/database/worked-failures.md` | Failure archive, mechanism level | Each entry: the rule, the rows or statements that broke it, why one bad row took down the whole unit, why the symptom surfaced elsewhere, the evidence, the fix and the guard | First entry verified against `08d2dee`, `2f662b7`, `b22fbe0`, `api/_lib/db.ts`, `src/services/seedService.ts` and the rig reproduction recorded in `docs/engineering/layout-grid-responsive-consistency.md` | CANONICAL (history) | Append a case only after its fix and guard exist | Low — cited from `database-schema-design` and `database-testing` |

## 2. Security and tenant isolation

| Path | Purpose | Summary | Verification | Status | Action | Removal risk |
| --- | --- | --- | --- | --- | --- | --- |
| `docs/security/overview.md` | Security summary | Firebase identity, server verification, workspace isolation, rate limiting, secret handling | Consistent with `db.ts` and `0023_api_rate_limits.sql` | CANONICAL (summary) | Keep; link to the deeper documents | Medium |
| `docs/security/action-level-authorization-matrix.md` | Per-action authz | Two identity modes, token scope checks, the five-minute token cache expiry window, what is proven per action | Baseline `fdf41f1`; describes the cache limitation honestly | CANONICAL | Keep; cite from the review skill | Medium |
| `docs/security/backend-referential-integrity-audit.md` | Phase 0 audit | BE-01…BE-08 findings with current disposition | Findings marked implemented match the code (`IMMUTABLE_OWNERSHIP_FIELD`, `WORKSPACE_CONFLICT`, `WRITE_RELATIONSHIPS`) | CANONICAL (with history) | Keep; it is the record of why the write path looks as it does | Medium |
| `docs/security/backend-tenant-write-remediation.md` | BE-01/BE-02 fix record | The four ownership invariants and how they are enforced | Matches `executeWriteOps` exactly | HISTORICAL + CANONICAL detail | Keep; its invariants belong in the multi-tenancy skill | Low |
| `docs/security/campaign-target-tenant-remediation.md` | BE-03/BE-04 | Validate target ownership before persistence, `FOR SHARE`, reject whole save | Matches `campaigns.ts` and the tenant suite | HISTORICAL | Keep | Low |
| `docs/security/generic-delete-lifecycle-policy.md` | BE-08 policy | Soft delete vs hard delete per record class | Matches `GENERIC_HARD_DELETE_TABLES` and `LIFECYCLE_DELETE_REQUIRES_HANDLER` | CANONICAL (policy) | Keep; cite from the review skill | Medium |
| `docs/security/generic-write-relationship-integrity.md` | BE-05 | Which relationships are validated, locking order, batch rejection | Matches `WRITE_RELATIONSHIPS` and `validateWriteRelationships` | CANONICAL | Keep; the authoritative relationship list for generic writes | Medium |
| `docs/security/historical-data-integrity-audit.md` | BE-06 | How to run the read-only audit, what it covers, aggregate-only output | Matches `audit-tenant-integrity.mjs`; executed successfully in Phase 0 | CANONICAL | Keep; cite from the integrity skill | Medium |
| `docs/security/non-db-api-endpoints-and-trust-boundaries.md` | Non-DB routes | Route inventory and trust boundary per route | Baseline `0a119a5`; adjacent to the database, not about it | REFERENCE | Keep | Low |
| `docs/security/social-oauth-and-publishing-reliability-review.md` | OAuth/publishing review | Resolved vs open findings, reconciliation with current code | Reconciled 2026-12-19; claims match `socialPublish.ts` patterns | REFERENCE | Keep | Low |
| `docs/security/social-publishing-atomic-claim.md` | Atomic claim protocol | `approved | scheduled → publishing → published | failed`, guarded transition, ambiguous outcomes | Matches `socialPublish.ts` | REFERENCE | Keep; cite from the review skill's concurrency section | Low |
| `docs/archive/firestore-security-spec-phase-0.md` | Legacy Firestore spec | Historical data model and rules invariants | Archived; Firestore is no longer the data path (no `firebase/firestore` import remains) | HISTORICAL | Keep archived; it explains the text-id and `ownerId` decisions that survive in PostgreSQL | Low |

## 3. Architecture and agent instructions

| Path | Purpose | Summary | Verification | Status | Action | Removal risk |
| --- | --- | --- | --- | --- | --- | --- |
| `AGENTS.md` | Agent instructions | Start-here reading order, non-negotiable invariants (workspace from authenticated identity, tenant-qualified upserts, immutable ownership, conditional state transitions, no new tables before review), skill router | Invariants match `db.ts`; the router names `neon-postgres` for SQL/migrations | CANONICAL | Keep; Phase 3 adds the mandatory database routing policy here | High — it is the only instruction file |
| `docs/agents/skills-catalog.md` | Skill index | 26-row table matching the 26 skill directories, selection rules, adaptation loop, curated sources | `node scripts/generate-skills-index.mjs --check` reports the catalog and the generated index in step | CANONICAL (index) | Keep; the generated index is built from it | High |
| `docs/agents/skill-improvements.md` | Skill change log | Dated, evidence-backed entries for every durable skill change | Matches git history; the 2026-12-20 entry describes the migration dry-run work | CANONICAL | Keep; Phase 2 appends here | Medium |
| `docs/agents/domain.md` | Domain doc conventions | Single-context layout (provisional), glossary/ADR rules, links to the ownership map | Consistent with `domain-ownership-matrix.md` | CANONICAL | Keep | Medium |
| `docs/agents/issue-tracker.md` | Tracker protocol | GitHub issue conventions, labels, delivery flow | Adjacent | REFERENCE | Keep | Low |
| `docs/agents/matt-pocock-skills-setup.md` | Skill setup notes | How project-local skills are laid out and adapted | Matches `.agents/skills/` | REFERENCE | Keep | Low |
| `docs/agents/devops-automation-status.md` | DevOps inventory | Workflow inventory, verification runs, open decisions | Matches `.github/workflows/` | REFERENCE | Keep | Low |
| `docs/agents/pr-labels.md` | Label taxonomy | `type:*`, `area:*`, `size:*` and how they are applied | The taxonomy work has merged; the names match `.github/labels.json`, applied by `labels.yml` and `pr-labeler.yml` | REFERENCE | Keep | Low |
| `docs/architecture/api-action-catalogue-and-authorization.md` | Action catalogue | Dispatcher, 124 actions grouped, authorization boundary per group | Baseline `0a119a5`; `DB_ACTIONS` count is 124 today | REFERENCE | Keep; verify counts in Phase 4 | Low |
| `docs/architecture/api-boundaries.md` | Boundaries | UI → service → adapter → handler topology | Matches `src/services/pgClient.ts` | REFERENCE | Keep | Low |
| `docs/architecture/current-state-assessment.md` | Baseline assessment | Phase 0 architecture baseline at `0a119a5` | Dated, honest about partial coverage | HISTORICAL | Keep | Low |
| `docs/architecture/architecture-gap-analysis.md` | Gap register | Evidence-backed gaps, no schema changes authorized | Dated | REFERENCE | Keep | Low |
| `docs/architecture/workflows-catalog-and-diagrams.md` | Workflow catalogue | End-to-end flows and diagrams | Not re-verified line by line in Phase 0 | REFERENCE | Verify in Phase 4 | Low |
| `docs/architecture/frontend-business-journey-{baseline,map}.md`, `frontend-to-backend-dependency-map.md` | Frontend mapping | Routes, features, domain crosswalk | Frontend-focused; touches persistence only through services | Out of database scope | Leave | Low |
| `docs/agent-prompts/universal-platform-audit-and-foundation.md`, `docs/agents/prompts/devops-automation-platform-audit.md` | Execution prompts | Standing prompts for earlier audit programmes | Historical prompts, still referenced by the improvement log | HISTORICAL | Keep | Low |

## 4. Feature documents that describe persistence

| Path | Database content | Status | Action |
| --- | --- | --- | --- |
| `docs/architecture/ai-assistant.md` | Assistant tables, provider keys encrypted at rest, proposals and human approval | CANONICAL (feature) | Keep; cite from the schema skill where it constrains persistence |
| `docs/architecture/channel-sync.md` | `channel_feeds`, `channel_feed_nights`, sync lifecycle | CANONICAL (feature) | Keep |
| `docs/architecture/chatbot-service.md`, `docs/deployment/chatbot-staging-runbook.md` | Chatbot tables, transports, staging procedure | CANONICAL (feature) / REFERENCE (runbook) | Keep |
| `docs/architecture/social-media-service.md` | Social tables, OAuth state, publishing lifecycle | CANONICAL (feature) | Keep |
| `docs/domain/website-pricing.md` | Global pricing tables and the admin-only write rule | CANONICAL (feature) | Keep; the global-table exception must appear in the schema skill |
| `docs/domain/website-delivery-kit.md` | Delivery artifacts | REFERENCE | Keep |
| `docs/domain/competitor-intelligence.md`, `docs/reports/competitor-acceptance.md`, `docs/reports/competitor-brief-audit.md`, `docs/reports/competitor-pre-implementation-audit.md`, `docs/reports/competitor-final-report.md` | Competitor tables `0001`, acceptance against the brief | CANONICAL (feature) + HISTORICAL (audits, final report) | Keep; do not delete the audits — they explain why the intelligence model is separate from CRM |
| `docs/development/e2e.md` | The one end-to-end journey with the database as the judge | CANONICAL (testing) | Keep; cite from the testing skill |
| `docs/reports/open-defects.md` | Defect log; entries 5 and 6 are filter/sort latency and pagination | HISTORICAL, partially live | Keep; the latency entries are the only written evidence of a performance problem |
| `docs/roadmap/universal-platform-evolution-plan.md`, `docs/roadmap/implementation-backlog.md` | Proposed entities and sequencing | REFERENCE (explicitly proposed) | Keep; must stay marked proposed |
| `docs/architecture/api-contract.md`, `docs/architecture/api-contract-conventions.md` | Generated contract and its conventions | CANONICAL (generated) | Keep; `api-contract.md` is generated by `scripts/generate-api-contract.mjs` — never hand-edit |
| `docs/pr/*` (7 files) | PR bodies and closing comments, including #17 (database as the judge), #19 (backup and a restore that was run), #20 (boundary contract) | HISTORICAL | Keep; they are the evidence record for merged work |
| `docs/README.md` | Documentation index | Corrected in Phase 4 to 31 migrations (`0000`–`0030`) | CANONICAL | Keep in step with the tree when the range changes |
| `README.md` | Project readme | Corrected in Phase 4 to `0000`–`0030` in both places; accurate on the access model | CANONICAL | Keep in step with the tree |

## 5. Out of database scope (listed so the register is complete)

`docs/a11y/a11y-audit.md`, `docs/seo/technical-seo-audit.md`, `docs/engineering/spacing.md`, `docs/engineering/motion-system.md`, `docs/migration/design-migration.md`, `docs/migration/design-migration-final-report.md`, `docs/engineering/layout-audit-matrix.md`, `docs/engineering/layout-grid-responsive-consistency.md`, `docs/reports/performance-lcp-remediation.md`, `.agents/skills/*/SKILL*.md` (covered in `skills-coverage.md`), `.github/PULL_REQUEST_TEMPLATE.md`.

## 6. Duplicate and conflicting pairs

| Pair | Nature | Resolution direction |
| --- | --- | --- |
| `docs/database/overview.md` vs `docs/architecture/migration-compatibility-strategy.md` | Both describe migration practice; the first lists commands, the second states policy | Not duplicates. The engineering guide should link both rather than restate them |
| `docs/database/relational-ownership-and-integrity-map.md` vs `docs/security/generic-write-relationship-integrity.md` | Both enumerate generic-write relationships; the security document is current, the map is broader but older | Map stays the broad inventory; the security document stays the enforcement record; both must be regenerated from `WRITE_RELATIONSHIPS` in Phase 4 |
| `db.ts` `WRITE_RELATIONSHIPS` vs `audit-tenant-integrity.mjs` `applicationRelationships` | The same inventory is maintained twice in code | Not a documentation defect; Phase 2 must tell agents to update both, and Phase 5 should test that they agree |
| `README.md` / `docs/README.md` migration range vs the tree | Stale count | Resolved in Phase 4: both now say `0000`–`0030` |

## 7. Register totals

| Status | Count |
| --- | --- |
| CANONICAL | 24 |
| REFERENCE | 17 |
| HISTORICAL | 7 |
| NEEDS_VERIFICATION | 1 (`relational-ownership-and-integrity-map.md`) |
| OUTDATED | 1 (`migration-object-inventory.md`) |
| CONFLICTING | 2 (`README.md`, `docs/README.md`) |
| DUPLICATE | 0 |
| OBSOLETE | 0 |

No file in this register is proposed for deletion. The stale counts are corrected in place in Phase 4, with the older numbers kept as history where they explain a decision.
