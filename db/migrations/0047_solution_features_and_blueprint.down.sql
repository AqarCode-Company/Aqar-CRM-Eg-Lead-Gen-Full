-- WARNING: This rollback permanently removes every solution feature, every delivery blueprint and
-- every blueprint step. It is intended only for a disposable database. Export the rows first.
-- Children are dropped first: the composite foreign keys would refuse the parent drops otherwise,
-- and a step holds both a blueprint key and a feature key.

drop table if exists crm.solution_blueprint_steps;
drop table if exists crm.solution_blueprints;
drop table if exists crm.solution_features;
