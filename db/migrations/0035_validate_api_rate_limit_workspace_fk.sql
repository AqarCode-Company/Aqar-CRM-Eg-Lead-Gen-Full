-- 0035_validate_api_rate_limit_workspace_fk.sql
-- 0031 added api_rate_limits_workspace_fk as NOT VALID so deploying it did not scan the table and
-- did not lock out concurrent writes. Nothing has validated it since, which leaves the constraint
-- half-enforced: every new write is checked, no existing row ever was, and the catalog still reports
-- convalidated = false for the constraint that is supposed to guarantee the tenant boundary.
--
-- The validation is guarded. An orphan row makes `validate constraint` fail on its own terms and
-- leaves the migration half-applied in a way the ledger cannot describe, so the check runs first and
-- refuses with the row count instead of the error PostgreSQL would give.
--
-- VALIDATE CONSTRAINT takes SHARE UPDATE EXCLUSIVE on this table (and ROW SHARE on crm.workspaces),
-- so concurrent writes continue while it scans. The table holds one row per workspace and action.

do $$
declare orphans bigint;
begin
  select count(*) into orphans
    from crm.api_rate_limits r
   where not exists (select 1 from crm.workspaces w where w.id = r.workspace_id);

  if orphans > 0 then
    raise exception 'crm.api_rate_limits holds % rows whose workspace does not exist; resolve them before validating api_rate_limits_workspace_fk', orphans;
  end if;
end $$;

alter table crm.api_rate_limits
  validate constraint api_rate_limits_workspace_fk;
