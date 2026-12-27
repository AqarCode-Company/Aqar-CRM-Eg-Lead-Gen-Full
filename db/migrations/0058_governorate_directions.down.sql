-- Rollback of 0058_governorate_directions.sql.
--
-- Clears the direction of every seeded governorate, including one somebody changed afterwards: no row
-- records where its direction came from. Nothing else about the region changes.

update crm.regions
   set direction = null
 where direction is not null
   and id like workspace_id || '\_%'
   and substr(id, length(workspace_id) + 2) ~ '^(eg|sa)_gov_[a-z_]+$';
