# BE-05 — Generic write relationship integrity

## Security invariant

Every relationship written through the generic `/api/db/write` pipeline must resolve to a record owned by the authenticated workspace. For company, contact, and opportunity parents, soft-deleted records are not valid targets. Relationship checks execute inside the existing write transaction before any operation is persisted; a failed relationship rejects the whole batch. Parent rows are locked in deterministic ID order with `FOR SHARE`, and existing child rows are locked with `FOR UPDATE`, so concurrent parent soft-deletes/reassignments or child updates cannot invalidate the merged-row validation before commit.

## Covered generic-write relationships

| Child collection | Relationship fields | Required invariant |
| --- | --- | --- |
| companies | sectorId, countryId, governorateId, cityId, areaId, sourceId, tagIds | Every referenced row belongs to the caller workspace |
| contacts | companyId | Company belongs to caller workspace and is active |
| opportunities | companyId, sectorId, stageId | Company is active; sector and stage belong to caller workspace |
| activities | companyId, contactId, opportunityId | All references are workspace-owned and active; contact/opportunity must belong to the selected company |
| attachments | companyId, opportunityId | Company and opportunity are workspace-owned and active; opportunity must belong to selected company |
| pipelineStages | sectorId | Sector belongs to caller workspace |
| regions | countryId, parentId | Country and parent region belong to caller workspace |
| importRows | importBatchId | Import batch belongs to caller workspace |

The relationship allowlist is server-owned. SQL identifiers are never derived from request field values, and all IDs are passed as query parameters.

## Update and upsert behavior

For updates and same-workspace upserts, validation evaluates the merged persisted row plus incoming assignments while holding a row lock on the existing child record. This prevents a partial update from changing a parent while leaving an existing child reference attached to a different company. A foreign-workspace ID collision remains governed by the existing `WORKSPACE_CONFLICT` behavior.

## Error contract

- `400 INVALID_RELATIONSHIP`: referenced row is missing, soft-deleted where active parents are required, or belongs to another workspace.
- `400 RELATIONSHIP_MISMATCH`: related records belong to different companies.
- Existing tenant ownership and conflict error contracts remain unchanged.

## Validation

PostgreSQL integration regressions cover foreign company references, cross-company activity links, and foreign tag IDs. The existing write transaction is responsible for rolling back all earlier operations in a batch if any relationship fails.

## Deliberate boundary

This change validates tenant ownership and core parent consistency. It does not silently repair historical orphan rows, rewrite existing data, or impose unverified business rules such as requiring every optional region level to have a particular parent level. Those require a separate data audit and migration plan.
