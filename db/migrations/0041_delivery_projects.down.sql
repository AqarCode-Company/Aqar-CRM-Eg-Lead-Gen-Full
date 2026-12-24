-- WARNING: This rollback permanently removes every delivery project, milestone and deliverable.
-- It is intended only for a disposable database. Export the rows before running it.
-- Children are dropped first; the composite foreign keys would refuse the project drop otherwise.

drop table if exists crm.delivery_deliverables;
drop table if exists crm.delivery_milestones;
drop table if exists crm.delivery_projects;
