-- Reverses only what 0042 added. The table is new, so dropping it loses no earlier data.
drop table if exists crm.commercial_proposals;
-- The two unique indexes on the table (workspace+reference, workspace+supersedes) go with it.
