-- 0036_workflow_approvals.sql
-- Approval decisions for a workflow stage run. An approval is evidence: a transition that requires
-- approval reads it from here instead of trusting the request payload.
--
-- There is no membership or role model yet (deferred), so an approver is a workspace user id and
-- the limitation is recorded in docs/domain/workflow-engine.md.

create table if not exists crm.workflow_approvals (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  stage_run_id text not null,
  approver_id  text not null,
  decision     text not null check (decision in ('approved', 'rejected')),
  reason       text,
  decided_at   timestamptz not null default now(),
  unique (workspace_id, id),
  -- One decision per approver per stage run; a changed decision replaces the previous one.
  unique (stage_run_id, approver_id),
  foreign key (workspace_id, stage_run_id)
    references crm.workflow_stage_runs (workspace_id, id) on delete cascade
);

create index if not exists workflow_approvals_run_idx
  on crm.workflow_approvals (workspace_id, stage_run_id);
