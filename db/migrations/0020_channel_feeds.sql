-- 0020_channel_feeds.sql
-- The channel-sync half that needs no partner agreement: one row per listing feed, and the
-- nights that feed holds. Booking.com and Airbnb both publish an iCalendar URL per listing, so
-- a property can be synced today by reading those and publishing one of ours in return.
-- Rollback: 0020_channel_feeds.down.sql.
--
-- Additive only. Nothing here reads or rewrites crm.channel_accounts or crm.channel_messages:
-- the messaging layer and the availability layer are separate on purpose, because a client can
-- sync calendars without ever connecting a WhatsApp number.

create table if not exists crm.channel_feeds (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  company_id    text references crm.companies(id) on delete set null,
  -- Which channel publishes this feed, and what the property calls the listing.
  channel       text not null check (channel in ('booking', 'airbnb', 'expedia', 'other')),
  listing_name  text not null,
  -- 'in' reads the channel's calendar; 'out' is the feed we publish for the channel to read.
  direction     text not null default 'in' check (direction in ('in', 'out')),
  ics_url       text,
  -- The token in our own outbound URL. Opaque, revocable, and never the workspace id.
  out_token     text,
  last_synced_at timestamptz,
  last_status   text not null default 'new' check (last_status in ('new', 'ok', 'failed')),
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, channel, listing_name, direction)
);

create index if not exists channel_feeds_workspace_idx
  on crm.channel_feeds (workspace_id, channel);

create unique index if not exists channel_feeds_out_token_idx
  on crm.channel_feeds (out_token) where out_token is not null;

-- One row per taken night. A night is a date, not a timestamp: a booking from the 3rd to the
-- 6th holds the 3rd, 4th and 5th, which is what the parser in api/_lib/channelSync.ts returns.
create table if not exists crm.channel_feed_nights (
  feed_id     text not null references crm.channel_feeds(id) on delete cascade,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  night       date not null,
  -- Which of our records put the night there, when we know: a reservation, or the feed itself.
  source      text not null default 'feed' check (source in ('feed', 'reservation', 'manual')),
  external_uid text,
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  primary key (feed_id, night)
);

create index if not exists channel_feed_nights_workspace_idx
  on crm.channel_feed_nights (workspace_id, night);
