-- Rollback for 0036_workflow_foundation.sql. Remove workflow runtime and definitions only.
drop table if exists crm.workflow_events;
drop table if exists crm.workflow_approvals;
drop table if exists crm.workflow_assignments;
drop table if exists crm.workflow_stage_runs;
drop table if exists crm.workflow_instances;
drop table if exists crm.workflow_transition_rules;
drop table if exists crm.workflow_stage_definitions;
drop table if exists crm.workflow_template_versions;
drop table if exists crm.workflow_templates;
