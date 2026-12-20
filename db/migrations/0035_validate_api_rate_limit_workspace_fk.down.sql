-- Reverses the validation, not the constraint. A rollback of this migration is a decision to stop
-- trusting the historical rows, not a reason to lose the tenant boundary, so the foreign key stays
-- and only its validation flag goes back.
--
-- PostgreSQL has no `alter table ... not valid` for an existing constraint, so the constraint is
-- replaced inside one transaction: concurrent writes block on the table lock until the commit and
-- never see the table without a foreign key.
alter table crm.api_rate_limits
  drop constraint if exists api_rate_limits_workspace_fk;

alter table crm.api_rate_limits
  add constraint api_rate_limits_workspace_fk
  foreign key (workspace_id) references crm.workspaces (id) on delete cascade not valid;
