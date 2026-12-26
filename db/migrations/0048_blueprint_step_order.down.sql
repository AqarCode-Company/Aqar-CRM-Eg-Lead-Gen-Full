-- Reverts the position constraint to the 0047 unique index.
alter table crm.solution_blueprint_steps
  drop constraint if exists solution_blueprint_steps_position_key;
create unique index if not exists solution_blueprint_steps_position_uidx
  on crm.solution_blueprint_steps (workspace_id, blueprint_id, position);
