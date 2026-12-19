# Campaign target tenant-boundary remediation

**Findings:** BE-03 and BE-04 from the Phase 0 backend referential-integrity audit.
**Implementation:** `api/_lib/campaigns.ts`.

## BE-03 — Validate target ownership before persistence

- Validate every target's shape; malformed entries are rejected rather than silently skipped.
- Within the save transaction, collect distinct company IDs and select only rows matching the authenticated `workspace_id` and `is_deleted = false`.
- Use `FOR SHARE` to hold validated company rows against concurrent soft deletes and ownership updates while target rows are written.
- Reject the entire campaign save with HTTP 400 (`invalid_targets`) if any requested company is missing, deleted, or owned by another workspace.
- Perform this validation before campaign, step, or target writes, so invalid requests cannot leave partial campaign data.
- Check the campaign upsert `RETURNING` result and return a conflict when the supplied campaign ID belongs to another workspace.

## BE-04 — Scope campaign detail reads

- Read campaign steps and targets with both `campaign_id` and authenticated `workspace_id`.
- Join companies on both company ID and workspace ID, and exclude soft-deleted companies from the detail projection.
- Mask company-linked `contact_id`, `address`, and `domain` fields when either the company or its optional contact reference fails the same-workspace, same-company, active-record joins.
- Use a left join so a corrupted target remains observable as an integrity mismatch without exposing the foreign company's name.
- Mask the target's `company_id` and `name_ar` when the company does not satisfy the tenant join.
- Emit a structured server-side warning with campaign ID, workspace ID, and mismatch count; do not include foreign company fields.
- Scope campaign list counts and approval counts to the same workspace as their parent campaign.
- Before approval, lock and revalidate every target against an active same-workspace company; any non-null contact reference must also resolve to an active same-workspace contact belonging to that company. Invalid historical targets keep the campaign in draft.

## PostgreSQL regression coverage

The existing `tests/integration/dbTenantBoundary.postgres.test.ts` now covers:

1. A workspace attempting to save a campaign with both a foreign company and a soft-deleted company; the entire save is rejected and no campaign/target rows are persisted.
2. A deliberately corrupted cross-workspace campaign target; campaign detail masks company/contact IDs, address, and domain for both foreign companies and foreign contacts, and excludes steps belonging to another workspace.
3. Approval rejects historical cross-workspace targets and leaves the campaign in draft.
4. Approval rejects a target contact that belongs to a different company, while valid same-workspace campaigns can still be approved.
4. The earlier BE-01 and BE-02 generic write regressions remain in the same PostgreSQL suite.

## Acceptance gates

- [ ] PostgreSQL security integration suite passes against the disposable CI database.
- [ ] Client and server TypeScript checks pass.
- [ ] Full unit, contract, and PostgreSQL test workflow passes.
- [ ] Review confirms no campaign target can be persisted without same-workspace active-company validation.
- [ ] Review confirms no campaign detail query can project foreign company data.