-- Store outbound channel feed bearer credentials as one-way digests.
-- The raw token is returned only by create/rotate; rollback intentionally revokes all current links.

create extension if not exists pgcrypto;

alter table crm.channel_feeds
  add column if not exists out_token_hash text;

update crm.channel_feeds
   set out_token_hash = encode(digest(out_token, 'sha256'), 'hex'),
       out_token = null
 where out_token is not null
   and out_token <> '';

create unique index if not exists channel_feeds_out_token_hash_idx
  on crm.channel_feeds (out_token_hash)
  where out_token_hash is not null;
