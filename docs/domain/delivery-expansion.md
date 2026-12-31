# Delivery expansion opportunities

CRM & Sales owns the opportunity. Delivery & Success owns the project that may
originate an expansion. A project can have several expansion opportunities.
An opportunity has at most one originating project.

## Data flow

1. Sales creates an opportunity for the existing company in CRM.
2. After the project is delivered or closed, Delivery links that opportunity
   from the project details screen.
3. The link is stored in `crm.opportunities.source_delivery_project_id`.
   Both the project details and CRM opportunity views read the same record.
4. Removing the link leaves the CRM opportunity intact.

The original sale cannot be linked as its own expansion. The project and
opportunity must have the same company and workspace. Changing a linked
opportunity's company is refused by the database constraint until the link is
removed. Existing rows are left unlinked, with no inferred historical data.

## Migration and recovery

Migration `0083` follows the native catalog migration `0082`. Merge the
catalog branch first, then apply the migration chain through the repository's
manual database migration workflow on `main` before deploying the new code.
Use the workflow's dry run to inspect pending migrations. After applying,
verify the ledger contains `0083_opportunity_delivery_expansion` and test a
link and removal with an appropriate test record.

The down migration is for disposable databases and refuses to run while any
expansion links remain. For production, retain the data and use a reviewed
forward migration if a correction is needed.
