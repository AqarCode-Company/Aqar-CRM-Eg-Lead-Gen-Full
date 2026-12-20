-- A row cannot stay in a state the previous vocabulary does not know. A post still marked
-- publishing has an unknown provider outcome, so it is recorded as failed (with its error text)
-- rather than silently returned to the schedule.
update crm.social_posts
   set status = 'failed',
       error = coalesce(error, 'Rolled back while publishing (migration 0032 down)'),
       updated_at = now()
 where status = 'publishing';

do $$
declare constraint_name text;
begin
  for constraint_name in
    select conname
      from pg_constraint
     where conrelid = 'crm.social_posts'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%publishing%'
  loop
    execute format('alter table crm.social_posts drop constraint %I', constraint_name);
  end loop;
end $$;

alter table crm.social_posts
  add constraint social_posts_status_check
  check (status in ('draft', 'in_review', 'approved', 'scheduled', 'published', 'failed', 'rejected'));
