-- Reverses only what 0042 added. The table is new, so dropping it loses no earlier data.
drop table if exists crm.commercial_proposals;
-- The unique index on the table (workspace+reference) goes with it.
