-- 0052_delivery_onboarding_steps.sql
-- Client onboarding as a second checklist on the delivery project.
--
-- 0046 gave a project one checklist: the criteria a handover is judged against. Bringing the client
-- on board is the same kind of list - a line, its state, who moved it - about a different question,
-- so it is a kind of checklist row and not a second table (execution backlog, B-46).
--
-- Every row that exists is a qualification criterion, which is what the default says, so nothing is
-- backfilled and code that does not know the column keeps working. A constant default does not
-- rewrite the table.
--
-- Rollback: 0052_delivery_onboarding_steps.down.sql. It keeps every row, so onboarding steps then
-- read as qualification criteria.

alter table crm.delivery_checklist_items
  add column if not exists kind text not null default 'qualification';

alter table crm.delivery_checklist_items
  drop constraint if exists delivery_checklist_items_kind_ck;

alter table crm.delivery_checklist_items
  add constraint delivery_checklist_items_kind_ck
  check (kind in ('qualification', 'onboarding'));
