# BE-05 — Generic write relationship integrity

## Security invariant

Every relationship written through the generic `/api/db/write` pipeline must resolve to a record owned by the authenticated workspace. For company, contact, and opportunity parents, soft-deleted records are not valid targets. Relationship checks execute inside the existing write transaction before any operation is persisted; a failed relationship rejects the whole batch. Matching parent rows are locked in ID order with `FOR SHARE` during relationship lookups, and existing child rows are locked with `FOR UPDATE`, so concurrent parent soft-deletes/reassignments or child updates cannot invalidate the merged-row validation before commit.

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

## Domain consistency enforced by the generic write boundary

The relationship allowlist now distinguishes soft-delete state from lookup activation state. Newly selected sectors, countries, regions, and sources must be active; companies, contacts, and opportunities used as parents must not be soft-deleted. An unchanged legacy lookup link remains editable after that lookup is deactivated, but it cannot be newly assigned. Tags remain workspace-scoped because the current tag model has no activation flag.

Additional invariants are checked against the merged persisted row plus incoming assignments:

- **Company geography:** newly selected governorate/city/area IDs must be active regions in the selected country and have the matching region level. A selected city must be a child of the selected governorate when one is supplied; an area requires a selected city and must be its child.
- **Region hierarchy:** only `governorate`, `city`, and `area` are accepted. Governorates are roots; new city/area assignments require an active governorate/city parent respectively; unchanged legacy region links remain editable. Parent and child must belong to the same country.
- **Opportunity pipeline:** when `stageId` is supplied, the stage must belong to the opportunity's sector and its canonical `code` must equal the opportunity's denormalized `stageCode`. The UI groups stages by sector and persists both values, so accepting a mismatch would put a deal in a stage from another pipeline.

These checks preserve the existing optionality of company governorate/city/area fields. They do not invent a requirement that every company must have a complete address hierarchy, and they do not infer an opportunity stage when legacy rows only have `stageCode`.

## Region lifecycle protection

A region cannot be deactivated while it still has active child regions. The generic write transaction rejects this with `409 REGION_HAS_ACTIVE_CHILDREN`; callers must first deactivate or reparent the children explicitly. This avoids silently leaving an active city or area under an inactive parent and does not introduce an implicit cascade.

## Update and upsert behavior

For updates and same-workspace upserts, validation evaluates the merged persisted row plus incoming assignments while holding a row lock on the existing child record. This prevents a partial update from changing a parent while leaving an existing child reference attached to a different company. A foreign-workspace ID collision remains governed by the existing `WORKSPACE_CONFLICT` behavior.

## Error contract

- `400 INVALID_RELATIONSHIP`: referenced row is missing, soft-deleted where active parents are required, or belongs to another workspace.
- `400 RELATIONSHIP_MISMATCH`: related records belong to different companies.
- Existing tenant ownership and conflict error contracts remain unchanged.

## Validation

PostgreSQL integration regressions cover foreign company references, cross-company activity links, foreign tag IDs, inactive lookup targets, preservation of unchanged legacy inactive references, mismatched company region chains, invalid region parent levels, opportunity stage/sector/code mismatches, and valid same-sector/location paths. The existing write transaction is responsible for rolling back all earlier operations in a batch if any relationship fails.

## Deliberate boundary

This change validates tenant ownership and core parent consistency. It does not silently repair historical orphan rows, rewrite existing data, or impose unverified business rules such as requiring every optional region level to have a particular parent level. Those require a separate data audit and migration plan.
