-- A workspace that exists to be looked at, not used: the Meta reviewer signs into it, walks every
-- screen, and cannot change a row. Reads are untouched; the write path refuses with DEMO_READ_ONLY.
alter table crm.workspaces add column if not exists is_demo boolean not null default false;
