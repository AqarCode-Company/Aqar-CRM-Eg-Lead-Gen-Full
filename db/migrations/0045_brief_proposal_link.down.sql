-- 0045_brief_proposal_link.down.sql
-- Removes the link from a brief to the proposal it produced. The brief, its requirements and its
-- risks are untouched: the column is the only thing this migration added that carries data, and the
-- data it carries is the link itself.

drop index if exists crm.solution_briefs_produced_proposal_uidx;
drop index if exists crm.solution_briefs_produced_proposal_idx;

alter table crm.solution_briefs
  drop constraint if exists solution_briefs_produced_proposal_fk;

alter table crm.solution_briefs
  drop column if exists produced_proposal_id;
