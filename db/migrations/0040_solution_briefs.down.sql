-- WARNING: This rollback permanently removes every solution brief, requirement and risk.
-- It is intended only for a disposable database. Export the rows before running it.
-- Children are dropped first; the composite foreign keys would refuse the brief drop otherwise.

drop table if exists crm.solution_risks;
drop table if exists crm.solution_requirements;
drop table if exists crm.solution_briefs;
