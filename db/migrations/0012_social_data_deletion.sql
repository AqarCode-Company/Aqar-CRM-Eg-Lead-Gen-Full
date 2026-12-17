-- 0012_social_data_deletion.sql
-- One row per data deletion request Meta sends us, so a person who quotes a confirmation code can
-- be answered for. Rollback: 0012_social_data_deletion.down.sql.
--
-- The request arrives from Meta with a signed_request and no user of ours. The signature is checked
-- before anything in it is read; what is stored here is the app-scoped user id Meta sent, the code
-- we handed back, and when it arrived. No message, no comment, no page token.
create table if not exists crm.social_data_deletion_requests (
  id                uuid primary key,
  meta_user_id      text,
  confirmation_code text not null unique,
  status            text not null default 'received'
                    check (status in ('received', 'completed', 'no_data')),
  received_at       timestamptz not null default now(),
  completed_at      timestamptz,
  note              text
);

create index if not exists social_data_deletion_requests_code_idx
  on crm.social_data_deletion_requests (confirmation_code);

create index if not exists social_data_deletion_requests_received_idx
  on crm.social_data_deletion_requests (received_at desc);
