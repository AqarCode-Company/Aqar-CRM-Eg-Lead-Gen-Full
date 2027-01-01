-- Rollback of 0091_channel_feed_token_hash.sql.
-- Raw tokens cannot be recovered from their hashes. Dropping the digest revokes existing links;
-- owners must rotate each outbound feed after the old application version is deployed.

drop index if exists crm.channel_feeds_out_token_hash_idx;

alter table crm.channel_feeds
  drop column if exists out_token_hash;

update crm.channel_feeds
   set out_token = null
 where direction = 'out';
