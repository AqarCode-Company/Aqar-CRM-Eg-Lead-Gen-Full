-- Rollback of 0053_delivery_project_one_per_opportunity.sql.
--
-- Drops the unique index, so a project may again point at an opportunity another project already
-- holds. No row is changed and nothing is deleted: the duplicate links the up migration cleared are
-- not restored, because the file did not record which project held them.

drop index if exists crm.delivery_projects_ws_opportunity_uidx;
