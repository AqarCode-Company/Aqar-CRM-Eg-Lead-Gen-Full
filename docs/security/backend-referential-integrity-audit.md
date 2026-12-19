# Backend Referential Integrity and Authorization Audit

**Audit branch:** `chore/universal-platform-phase-0-audit`  
**Source baseline:** `80d49020a823d47a3266bf3bed59707e6b95f0b5`  
**Scope:** Generic PostgreSQL CRUD, campaign persistence/read paths, assistant proposal application, prospect stage transitions, extraction jobs, and the import service's write path.  
**Status:** This document preserves the source-level baseline findings and records their current disposition. BE-01/BE-02 generic-write ownership protections, BE-03/BE-04 campaign target/read protections, and the scoped BE-05 generic-write relationship rules are implemented on `main` with PostgreSQL regression coverage (BE-05 merged in PR #129 after PR #121). BE-05 coverage is complete for the current explicit generic-write allowlist, not exhaustive across every specialized handler. Schema-wide composite foreign keys, BE-06/BE-07, lifecycle-aware deletion (BE-08), and remaining handler-by-handler authorization review remain separate gates.

## 1. Executive summary

The backend has useful tenant controls: authenticated Firebase identity is resolved centrally, generic reads are workspace-scoped, generic updates/deletes include workspace predicates, specialized campaign/job/prospect handlers scope their parent records, and proposal application uses a transaction plus a locked proposal row.

However, the current generic write executor has a **confirmed tenant-boundary defect**: caller-controlled writes can mutate the ownership column, and an upsert conflict can reassign an existing row across workspaces. This is a security issue, not merely a missing foreign key. It must be fixed and covered by negative integration tests before the generic write endpoint is considered safe for universal-platform entities.

A second confirmed issue exists in campaign target handling: campaign target company IDs are accepted without a same-workspace lookup, while the campaign detail query joins companies by ID alone. Since the migration's foreign keys are ID-only rather than workspace-composite, a target from another workspace can be attached and its company name returned through the caller's campaign detail response.

The audit also found a broader pattern: specialized modules often scope the parent row correctly, but related child/parent ownership is not consistently asserted in SQL or guaranteed by composite foreign keys. This must be addressed per bounded context, not by assuming that the parent lookup makes every relationship safe.

## 2. Finding register

| ID | Severity | Area | Finding | Evidence status |
|---|---|---|---|---|
| BE-01 | Critical | Generic CRUD | `update` accepts caller-supplied `workspaceId` / `workspace_id` and can change the row's `workspace_id` after locating it in the caller's workspace. | Confirmed in executor source |
| BE-02 | Critical | Generic CRUD | `set` uses `ON CONFLICT (id) DO UPDATE` and includes `workspace_id` in the update list. A colliding ID can reassign an existing row from another workspace to the caller's workspace. | Confirmed in executor source |
| BE-03 | High | Campaigns | `saveCampaign` inserts caller-supplied `companyId` into campaign targets without first asserting that each company belongs to `user.uid`. | Confirmed in handler source |
| BE-04 | High | Campaign reads | `getCampaign` joins `campaign_targets.company_id` to `companies.id` without matching workspace IDs, so a cross-workspace target can expose the other company's `name_ar`. | Confirmed in handler source |
| BE-05 | High | Generic CRUD relationships | Baseline finding: generic writes did not validate referenced IDs and domain-specific hierarchy/lookup invariants consistently. | Remediated for the current generic-write allowlist in PR #129 with workspace, active-lookup, geography, region hierarchy, and opportunity-stage checks plus PostgreSQL regressions; specialized handlers and composite FK coverage remain open |
| BE-06 | Medium | Campaign consistency | Campaign steps/targets and campaign sends use ID-only FKs; there is no DB invariant that child `workspace_id` matches the referenced campaign/target/step workspace. | Confirmed migration DDL |
| BE-07 | Medium | Jobs consistency | Job items have separate workspace, job, and company references, but migration FKs are ID-only. Detail/worker child queries use parent IDs without repeating workspace joins. | Confirmed migration and handler source; exploitability not established |
| BE-08 | Medium | Generic deletion | Generic `delete` hard-deletes workspace-scoped allow-listed records; ID-scoped `users` and `workspaces` are explicitly refused. Lifecycle-aware soft-delete and domain-specific cascade policy are not enforced consistently by the shared executor. | Confirmed executor source; impact varies by table |
| BE-09 | Medium | Test coverage | Existing `dbSecurity.test.ts` covers Firebase verification and safe errors, not generic CRUD ownership mutation, cross-workspace upsert collision, or related-record validation. | Confirmed test source |

## 3. Critical generic-write defects

### BE-01 — Update can mutate tenant ownership

In `api/_lib/db.ts`, `executeWriteOps` skips only `id` and `ownerId` when building assignments. Other client-supplied fields are converted to snake case and accepted if the column exists. For an update, the SQL predicate correctly locates the row using both ID and the authenticated workspace, but the generated SET clause can still include `workspace_id`.

A client can therefore request an update to a record it owns and include `workspaceId: "<another-workspace>"` (or the snake-case column spelling). The row is found under the caller's workspace and then moved to the supplied workspace value.

**Required remediation:**
- Treat `workspace_id`, `owner_id`, creator/tenant identity, immutable IDs, and server-managed audit columns as non-client-writable for generic operations.
- Reject attempted ownership-field writes explicitly; do not silently ignore them.
- Add a DB-backed test that creates workspaces A and B, creates a row in A, attempts to update its workspace to B, and asserts a 4xx refusal plus unchanged ownership and data.
- Test both camelCase and snake_case input spellings.
- Keep the workspace predicate in the UPDATE WHERE clause even after the field is made immutable.

### BE-02 — Upsert conflict can reassign another tenant's row

For `set`, the executor prepends the authenticated `workspace_id` to insert columns, then builds the `ON CONFLICT (id) DO UPDATE` assignments from every insert column except `id`. This means `workspace_id = excluded.workspace_id` is part of the conflict update.

If a caller supplies an ID that already exists in another workspace, the conflict path can update that existing row's workspace ownership to the caller's UID. It is not enough that the insert's initial workspace value is server-derived: the conflict update itself must enforce ownership.

**Required remediation:**
- Use a conflict policy that updates only when the existing row is already owned by the authenticated workspace, e.g. a tenant-qualified conflict condition, and treat a zero-row conflict result as a conflict/not-found response.
- Never include tenant ownership in the mutable conflict SET list.
- Consider separating create and update operations instead of overloading `set` with an implicit upsert.
- Add an integration test where A owns a row with a known ID and B attempts `set` with the same ID; assert B cannot read, alter, or claim the row and A's original row remains unchanged.
- Add tests for mixed-workspace operations in one transaction and for all generic collection types.

These two findings are one security remediation epic with separate PostgreSQL regression tests. The current implementation rejects mismatched ownership fields, tenant ID takeover, and verifies the stored row remains unchanged. Keep both findings open until the dedicated PostgreSQL workflow is green on the latest head and review confirms the SQL conflict predicate and update scope.

## 4. Campaign related-record boundary

### BE-03 — Target company is not validated against campaign workspace

`saveCampaign` validates that each target has a non-empty company ID and supported channel/tier. It then inserts the ID into `crm.campaign_targets` with `workspace_id = user.uid`. There is no preceding query proving that every target company belongs to that same workspace.

Migration `0007_campaigns.sql` defines:
- `campaign_targets.workspace_id` → `workspaces(id)`
- `campaign_targets.campaign_id` → `campaigns(id)`
- `campaign_targets.company_id` → `companies(id)`

These are separate ID-only FKs. They do not prove that the campaign, target, and company share the same workspace.

**Required remediation:**
- Before inserting targets, fetch all distinct requested company IDs using `WHERE workspace_id = $1 AND is_deleted = false`.
- Reject the entire campaign save if any target is missing, deleted, or outside the workspace; do not silently drop invalid targets.
- Validate contact IDs too if/when campaign target contact linking is accepted.
- Prefer composite tenant-qualified FKs after checking existing data and adding the required unique parent keys.
- Add a negative integration test for workspace B attempting to target a company owned by A.

### BE-04 — Campaign detail query can disclose a foreign company name

`getCampaign` first loads the campaign with `id = $1 AND workspace_id = $2`, which is correct. It then loads targets and joins `crm.companies` using only `c.id = t.company_id`, without `c.workspace_id = t.workspace_id` or `c.workspace_id = user.uid`.

Together with BE-03 and the ID-only FK, a target linked to another workspace's company can cause the campaign detail endpoint to return that company's `name_ar` to the campaign owner.

**Required remediation:**
- Add tenant equality to the join and scope child reads to the authenticated workspace.
- Treat a mismatched target as invalid data and log/alert it; do not rely on the join filter alone to hide integrity corruption.
- Add a test that seeds a cross-workspace target and verifies the detail response cannot disclose the foreign company.
- Add a consistency query to the data-integrity runbook before introducing composite constraints.

## 5. Other domain traces

### Assistant proposal application

Positive controls confirmed:
- Proposal lookup uses `id + workspace_id` and `FOR UPDATE`.
- Only an approved proposal proceeds; already-applied proposals are idempotently returned.
- `validateApplyOps` constrains the operation to one company update and at most one audit row, verifies the target company ID against the stored proposal payload, and restricts values to approved fields.
- The operation and proposal status update occur inside one transaction.
- The generic update path scopes the company update by ID and workspace.

Remaining caveat:
- The shared executor's ownership-field mutation issue must still be fixed centrally. The proposal field envelope currently limits normal company fields, but the generic executor must not depend on each caller having its own complete field allow-list.

### Prospect stage transition

Positive controls confirmed:
- Company is selected by ID, workspace, and non-deleted status.
- Stage is resolved within the same workspace and compatible sector.
- Company and opportunity updates are workspace-scoped and run in one transaction.

Follow-up:
- Add a regression test proving a stage from another workspace or sector is rejected and that no partial company/opportunity update occurs.

### Extraction jobs

Positive controls confirmed:
- Job creation starts from companies selected in the user's workspace.
- Job row and job items are inserted in one transaction with the same workspace ID.
- Job detail and step operations first load the job using ID plus workspace.

Integrity caveat:
- Migration `0010_jobs.sql` uses separate ID-only FKs for `job_items.job_id` and `job_items.company_id`; it does not enforce that job item, job, and company belong to the same workspace.
- Detail and worker child queries use `job_id`/item IDs without repeating workspace equality. The normal creation path supplies scoped IDs, so this audit does not claim a demonstrated cross-tenant exploit in the job flow. Composite constraints and defensive joins are still required to make the invariant durable.

### Import workflow

The import service builds company and contact records in the current workspace path and creates a primary contact with the newly generated company ID in the same chunk. However, the service relies on client-side reference bundles and the generic write adapter for persistence. The server-side generic executor does not independently validate that sector, country, region, source, tag, or related company IDs belong to the authenticated workspace. Treat import preview validation as UX, not a security boundary. The same gap is visible in the core CRM write services: `createContact`, `createOpportunity`, `createActivity`, and `createAttachmentMetadata` validate payload shape with Zod schemas and then write caller-supplied related IDs, but do not first load and verify the company/contact/opportunity/stage records in the same workspace. `createCompany` resolves its reference bundle in the client service layer; that bundle is not a server-side authorization boundary. These are structural validations, not relational ownership checks.

Required tests:
- Tamper with default sector/country/region IDs and row source/tag IDs before the write request.
- Attempt contact, opportunity, activity, and attachment creation with foreign company/contact/opportunity IDs and with an invalid or foreign stage ID.
- Attempt a contact/activity/opportunity write referencing a company or contact in another workspace.
- Verify all invalid relationships are rejected server-side and no partial batch is committed.

## 6. Generic delete semantics

The shared executor maps `delete` directly to SQL `DELETE FROM crm.<table> WHERE <scope> = user.uid AND id = ...`. This preserves tenant scope, but it is a hard delete and does not consult domain lifecycle rules, soft-delete flags, retention policies, or a domain-specific deletion approval flow.

Before reusing generic delete for new entities:
- classify each collection as hard-delete, soft-delete, archive, or immutable/audit;
- deny generic hard-delete for audit/evidence/history tables;
- document cascade behavior and retention obligations;
- add per-collection deletion tests and audit events.

## 7. Remediation order

1. **P0 / security hotfix — implemented in this PR, validation gate pending review:** BE-01 and BE-02. Lock tenant ownership in generic writes and add PostgreSQL integration tests.
2. **P1 / data boundary — implemented in this PR, validation gate pending review:** BE-03 and BE-04. Validate campaign target companies and tenant-scope campaign joins.
3. **P1 / generic relationship policy — scoped BE-05 implemented:** the current generic-write allowlist now validates workspace ownership, active lookup selection, company geography, region hierarchy, and opportunity stage consistency (PR #129). Continue with a separate specialized-handler relationship audit and schema-wide composite FK plan; do not describe those remaining tasks as unfinished BE-05 generic-write coverage.
4. **P2 / schema integrity:** introduce composite tenant-qualified FKs incrementally, after orphan and cross-workspace mismatch checks.
5. **P2 / lifecycle semantics:** replace unrestricted generic hard-delete with explicit per-entity deletion policies.
6. **P2 / test coverage:** add cross-tenant negative tests to the CI suite and include them in the security acceptance gate.

## 8. Required test matrix

| Scenario | Expected result |
|---|---|
| Workspace A updates its row with `workspaceId = B` | 4xx; row remains in A |
| Workspace B upserts an ID owned by A | 4xx/conflict; A's row unchanged |
| Workspace B inserts a campaign target using A's company ID | 4xx; no campaign/target partial writes |
| Campaign detail contains a target whose company belongs to another workspace | Foreign company data is not returned; integrity alert/test fails closed |
| Contact references a company in another workspace | 4xx; no write |
| Activity references a company/contact/opportunity from another workspace | 4xx; no write |
| Import payload contains foreign reference IDs | 4xx or row-level rejection with no unsafe relationship |
| Proposal attempts to change company ownership | Rejected by shared write executor |
| Generic delete targets another workspace's row | No effect and no disclosure |
| Mixed valid/invalid operations in one write batch | Transaction rolls back completely |

## 9. Audit limitations and explicit non-claims

- No production or live customer database was queried. Existing orphan/cross-workspace row counts are unknown.
- PostgreSQL regression tests now exercise generic ownership mutation, cross-workspace upsert collision, campaign target ownership, campaign detail disclosure, and selected relationship mismatches. A passing CI run is evidence for the disposable test schema only, not for production data.
- No application code or migration was changed in this audit commit.
- No claim is made that every DB action, every relation, or every role/permission rule has been exhaustively reviewed. The remaining action matrix is still open.
- The import workflow uses the Firestore-compatible client adapter; its exact deployed adapter/runtime behavior should be included in the integration test harness.

## 10. Primary source files

- `api/_lib/db.ts` — `COLLECTIONS`, `runWrite`, `executeWriteOps`, generic read/write scope.
- `tests/integration/dbTenantBoundary.postgres.test.ts` — disposable PostgreSQL regression coverage for tenant writes, campaign boundaries, and selected relationship invariants. `api/_lib/dbSecurity.test.ts` remains focused on Firebase identity and safe errors.
- `api/_lib/campaigns.ts` — `saveCampaign`, `getCampaign`, `approveCampaign`.
- `db/migrations/0007_campaigns.sql` — campaign/target/step/send foreign keys.
- `api/_lib/proposalApply.ts` — proposal envelope, row lock, transactional application.
- `api/_lib/prospects.ts` — workspace/sector-scoped stage transition.
- `api/_lib/jobs.ts` and `db/migrations/0010_jobs.sql` — job ownership and ID-only child relationships.
- `src/services/importService.ts` — client-side import validation and batch writes.
