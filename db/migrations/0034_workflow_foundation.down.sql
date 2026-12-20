-- Rollback for 0034_workflow_foundation.sql. Remove workflow runtime and definitions only.
drop trigger if exists workflow_transition_rules_draft_only on crm.workflow_transition_rules;
drop trigger if exists workflow_stage_definitions_draft_only on crm.workflow_stage_definitions;
drop trigger if exists workflow_template_versions_immutable on crm.workflow_template_versions;
drop function if exists crm.require_draft_workflow_definition();
drop function if exists crm.prevent_published_workflow_version_mutation();
drop table if exists crm.workflow_events;
drop table if exists crm.workflow_approvals;
drop table if exists crm.workflow_assignments;
drop table if exists crm.workflow_stage_runs;
drop table if exists crm.workflow_instances;
drop table if exists crm.workflow_transition_rules;
drop table if exists crm.workflow_stage_definitions;
drop table if exists crm.workflow_template_versions;
drop table if exists crm.workflow_templates;
