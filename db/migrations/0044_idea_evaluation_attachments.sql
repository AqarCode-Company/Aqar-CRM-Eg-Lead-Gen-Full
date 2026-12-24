-- Idea evaluation, and attachments that belong to a record.
--
-- Two Phase 3 capabilities the plan names for Venture Studio have no storage yet:
--
--   * "Evaluation". The idea aggregate carries a manual `priority` and says nothing about how the
--     idea was judged. The evaluation is scored against the sector taxonomy - the six sectors in
--     `crm.sectors` are the only industry taxonomy this schema has (decision 6, 2026-12-24) - so the
--     row keeps the sector the score was given in. An idea may be moved to another sector later; the
--     score that was given against hotels must not silently become a score against travel, so
--     `evaluation_sector_id` is a snapshot and not a join back to `sector_id`.
--
--   * "Attachments". `crm.attachments` was built for a company and an opportunity only, and every
--     column it needs to describe a stored file - the object key - is missing, because the legacy app
--     kept the file in Firestore and this table held the link. An idea therefore has nowhere to put a
--     file. `idea_id` and `storage_key` are added, and `company_id` stops being mandatory: an
--     attachment belongs to the record it was uploaded from, and a company-only attachment was the
--     one case that used to exist.
--
-- Nothing is backfilled. Every existing row keeps its company, has no storage key, and no idea.
--
-- Rollback: 0044_idea_evaluation_attachments.down.sql. It drops the evaluation columns, the two new
-- attachment columns and the indexes; it deletes the attachment rows that belong to an idea only,
-- because `company_id` becomes mandatory again and those rows have no company to point at.
alter table crm.ideas
  add column if not exists evaluation_impact smallint,
  add column if not exists evaluation_confidence smallint,
  add column if not exists evaluation_effort smallint,
  add column if not exists evaluation_sector_id text,
  add column if not exists evaluation_notes text,
  add column if not exists evaluated_at timestamptz,
  add column if not exists evaluated_by text;

-- An evaluation is all three criteria or none of them. A score computed from two of three is a
-- number nobody can reproduce, and a stored half-evaluation would be read back as a real one.
alter table crm.ideas
  add constraint ideas_evaluation_criteria_ck
  check (
    (evaluation_impact is null and evaluation_confidence is null and evaluation_effort is null)
    or (
      evaluation_impact is not null and evaluation_impact between 1 and 5
      and evaluation_confidence is not null and evaluation_confidence between 1 and 5
      and evaluation_effort is not null and evaluation_effort between 1 and 5
    )
  );

-- A row that carries criteria carries the moment they were given, so "when was this scored" is a
-- column and not a guess from `updated_at`.
alter table crm.ideas
  add constraint ideas_evaluation_time_ck
  check ((evaluation_impact is null) = (evaluated_at is null));

-- The sector a score was given in has to belong to the same workspace as the idea, the way the
-- idea's own sector does (0034). Added NOT VALID first to keep the repository's staged-constraint
-- pattern, then validated: no existing row has an evaluation sector.
alter table crm.ideas
  add constraint ideas_evaluation_sector_fk
  foreign key (workspace_id, evaluation_sector_id) references crm.sectors (workspace_id, id)
  not valid;
alter table crm.ideas validate constraint ideas_evaluation_sector_fk;

-- An attachment is uploaded from a record: the idea detail screen, or the company screen the table
-- already served. It has to belong to at least one of them.
alter table crm.attachments alter column company_id drop not null;

alter table crm.attachments
  add column if not exists idea_id text,
  add column if not exists storage_key text,
  add column if not exists created_by_uid text;

alter table crm.attachments
  add constraint attachments_parent_ck
  check (num_nonnulls(company_id, opportunity_id, idea_id) >= 1);

alter table crm.attachments
  add constraint attachments_workspace_idea_fk
  foreign key (workspace_id, idea_id) references crm.ideas (workspace_id, id)
  not valid;
alter table crm.attachments validate constraint attachments_workspace_idea_fk;

create index if not exists attachments_workspace_idea_idx
  on crm.attachments (workspace_id, idea_id, created_at desc);

-- One stored object per row: two rows may not claim the same file, or deleting one would take the
-- other's bytes with it.
create unique index if not exists attachments_workspace_storage_key_uidx
  on crm.attachments (workspace_id, storage_key)
  where storage_key is not null;

-- The audit screen reads one record's history. `audit_logs_ws_created_idx` leads with the workspace
-- and the time, which is the wrong order for "everything that happened to this idea": the entity and
-- its id come first here, so the read is an index range and not a filter over the workspace's log.
create index if not exists audit_logs_workspace_entity_idx
  on crm.audit_logs (workspace_id, entity, entity_id, created_at desc);
