# BE-06 — Historical Data Integrity Audit

## Objective

Establish a repeatable, non-destructive baseline for historical relational integrity in the CRM database before proposing any cleanup or constraint migration.

## Run

Provide a database connection explicitly; the script does not load secrets or select a database implicitly.

```bash
DATABASE_URL="$DATABASE_URL" bun run audit:tenant-integrity
```

The command runs inside a PostgreSQL `REPEATABLE READ, READ ONLY` transaction. For remote databases, it requires `sslmode=verify-full` and leaves certificate verification enabled; local disposable hosts may use `sslmode=disable`. It does not insert, update, delete, repair, or export row contents. Output is limited to table/constraint names and aggregate counts.

## Checks performed

For each declared foreign key where both tables belong to the `crm` schema, the audit reports:

- **Orphan rows:** populated child key values without a matching parent row.
- **Cross-workspace rows:** child and parent both exist and both expose `workspace_id`, but the workspace values differ.
- **Soft-deleted parent rows:** a child references a parent whose table exposes `is_deleted` and the referenced parent is marked deleted.
- **Inactive lookup rows:** a child references a lookup parent whose table exposes `is_active` and the referenced parent is inactive. This is reported as a data-quality finding; an unchanged historical link may remain valid for compatibility and is not automatically rewritten.

The script discovers tables and foreign keys from PostgreSQL catalogs at runtime, verifies each declared application relationship's required columns exist, and does not hardcode a table count or assume that a migration snapshot is the live schema.

## Scope and limitations

The audit covers two separate inventories: database-declared foreign keys discovered from PostgreSQL catalogs, and a schema-verified application-level inventory mirrored from `api/_lib/db.ts` `WRITE_RELATIONSHIPS`. The latter currently includes company reference data and `tag_ids`, contacts, opportunities, activities, attachments, pipeline stages, region hierarchy, import-row batches, and proposal field-source history linked to companies. It reports orphan references, cross-workspace references, soft-deleted parents where applicable, and cross-company activity/attachment links. Keep the inventory synchronized with the write validator whenever relationships change.

A separate feature-level consistency inventory checks relationships that must share a business parent and, when both sides expose `workspace_id`, the same workspace: campaign targets and sends must remain within the same company/campaign, social posts must use the same account as their calendar, channel messages must use the same channel account as their conversation, and competitor pricing observations must reference a service belonging to the same competitor. For each declared link it reports missing parents, business-parent mismatches, cross-workspace links, and soft-deleted parents when the parent table supports that flag.

A zero count for a declared FK does not prove the entire CRM data model is valid. It only means that the corresponding declared constraint produced no finding at the audit snapshot.

## Domain-level consistency checks

The audit also evaluates aggregate-only rules that span multiple relationship columns and cannot be represented by a single FK:

- **Company geography:** governorate/city/area levels, country consistency, selected city parent, and area-to-city linkage.
- **Region hierarchy:** governorates are roots; city parents are governorates; area parents are cities; parent and child share country and workspace.
- **Opportunity pipeline:** a selected `stage_id` belongs to the opportunity's sector and its canonical stage code matches `stage_code`.

The JSON report includes `applicationDomainRulesAudited`, `applicationDomainViolations`, and `applicationDomainFindings`. It also reports `inactiveParentRows` in the application relationship inventory. All values are aggregate counts only. The audit does not decide whether a historical inactive lookup should be reactivated, remapped, or retained; that is a separately reviewed domain/data decision.

## Operational safeguards

1. Run first against a disposable or staging database and review the aggregate output.
2. Run against production only with an approved read-only database role and a controlled maintenance window.
3. Store the aggregate report in an access-controlled engineering location; do not attach row samples or customer values.
4. Do not auto-repair findings. Classify ownership, retention, and business impact first.
5. Any remediation must be a separate reviewed migration with a dry-run plan, backup/restore readiness, and before/after counts.

## Next audit increment

Keep the application relationship and domain-rule inventories synchronized with `api/_lib/db.ts` and the generic write validator. Expand the inventory only when new application-level relationships are verified against migrations and the write path. Feature-specific JSON, polymorphic links (including `competitor_evidence_links.entity_type/entity_id`), and external-service identities remain explicitly out of scope until their ownership semantics are documented.
