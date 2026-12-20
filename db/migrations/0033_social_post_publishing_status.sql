-- 0033_social_post_publishing_status.sql
-- The publishing claim writes status = 'publishing' (api/_lib/socialPublish.ts), but the CHECK
-- added in 0011 never allowed that value: on a migrated database the claim update would fail.
-- Extend the vocabulary in place. The constraint is found by definition, not by an assumed name,
-- so a renamed or recreated constraint is still handled.

do $$
declare constraint_name text;
begin
  for constraint_name in
    select conname
      from pg_constraint
     where conrelid = 'crm.social_posts'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%in_review%'
  loop
    execute format('alter table crm.social_posts drop constraint %I', constraint_name);
  end loop;
end $$;

alter table crm.social_posts
  add constraint social_posts_status_check
  check (status in ('draft', 'in_review', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'rejected'));
