-- Defer position uniqueness until the end of a statement so two steps can exchange positions.
drop index if exists crm.solution_blueprint_steps_position_uidx;
alter table crm.solution_blueprint_steps
  add constraint solution_blueprint_steps_position_key
  unique (workspace_id, blueprint_id, position) deferrable initially immediate;
