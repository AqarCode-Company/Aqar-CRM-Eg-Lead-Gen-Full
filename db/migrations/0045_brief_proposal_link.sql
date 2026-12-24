-- 0045_brief_proposal_link.sql
-- A brief records the solution it produced.
--
-- docs/architecture/general-plan.md lists "Problem-to-Solution Mapping" as Application 03's first
-- capability. 0040 holds the problem and the proposed solution as text on the brief, and nothing
-- said which proposal the brief became - the execution backlog records exactly that gap (B-23:
-- "there is no mapping object"). This column is the mapping: the brief, once it is designed, names
-- the commercial proposal that carries it to a client.
--
-- The target is crm.commercial_proposals, not a new solutions table. Owner decision 11 keeps
-- Solution Studio on 0040 and forbids a second schema, and the proposal is the record the plan's
-- own vocabulary reaches next: decision 11 puts alternatives, versions and reviews "after the
-- accepted-proposal handoff". A proposal is the priced, client-facing document of the solution the
-- brief designed, so the link is the handoff itself.
--
-- One proposal is the product of at most one brief, so the link is unique per workspace when it is
-- set. A brief may take a later revision instead: the column moves to whichever proposal is the
-- current answer, and the audit row records what it pointed at before.
--
-- Additive only: one nullable column, one foreign key, two indexes. No existing row is rewritten.

alter table crm.solution_briefs
  add column if not exists produced_proposal_id text;

-- The proposal has to belong to the same workspace as the brief, the way every other cross-table
-- link in this schema is enforced. A null link is not checked (MATCH SIMPLE).
--
-- Deleting the proposal clears the link and keeps the brief. A withdrawn or superseded proposal does
-- not unsay the decision the brief records, and the brief is that record.
--
-- The drop before the add is what makes this file re-runnable: the column above is written with
-- `if not exists` for the same reason, and a migration replayed over a database that already took it
-- must be a no-op rather than a constraint-name error.
alter table crm.solution_briefs
  drop constraint if exists solution_briefs_produced_proposal_fk;

alter table crm.solution_briefs
  add constraint solution_briefs_produced_proposal_fk
  foreign key (workspace_id, produced_proposal_id)
  references crm.commercial_proposals (workspace_id, id)
  on delete set null (produced_proposal_id);

-- Reading the brief that produced a proposal, which is the direction the commercial screens need.
create index if not exists solution_briefs_produced_proposal_idx
  on crm.solution_briefs (workspace_id, produced_proposal_id)
  where produced_proposal_id is not null;

-- One brief per produced proposal. The API refuses the second link in its own words before the
-- database does; this is the constraint that makes the rule true if it ever stops.
create unique index if not exists solution_briefs_produced_proposal_uidx
  on crm.solution_briefs (workspace_id, produced_proposal_id)
  where produced_proposal_id is not null;
