-- Reverses only what 0034 added. The table is new, so dropping it loses no earlier data.
drop table if exists crm.ideas;
-- The unique index this migration added on sectors goes with it; the two foreign keys go with the
-- table above.
drop index if exists crm.sectors_workspace_id_id_uidx;
