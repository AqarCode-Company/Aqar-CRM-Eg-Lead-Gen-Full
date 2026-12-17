-- Rollback for 0008. Loses the timeline and any queued message.
drop table if exists crm.comms_outbox;
drop table if exists crm.comms_events;
