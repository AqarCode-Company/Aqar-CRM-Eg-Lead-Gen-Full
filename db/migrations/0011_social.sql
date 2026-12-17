-- 0011_social.sql
-- The social media service: the client's page, a month of content, the posts and the briefs that
-- make them, the owner's approval, what went out, what came back, and what the month did.
-- Rollback: 0011_social.down.sql.
--
-- Nothing here posts anything by itself. A row moves from draft to approved only by an explicit
-- action, and from approved to published only through the Graph API with a token this workspace
-- stored for that account.

-- One connected page, or one Instagram professional account, belonging to one client company.
-- The token is sealed with the same envelope as the assistant's provider key (secretBox.ts), so a
-- database dump on its own cannot publish anything.
create table if not exists crm.social_accounts (
  id               text primary key,
  workspace_id     text not null references crm.workspaces(id) on delete cascade,
  company_id       text references crm.companies(id) on delete set null,
  platform         text not null check (platform in ('facebook_page', 'instagram_business')),
  external_id      text,
  -- Instagram publishing runs through the Facebook Page that owns the account, so the IG row keeps
  -- the page it hangs off. Null on a Facebook row.
  page_id          text,
  display_name     text,
  status           text not null default 'pending'
                   check (status in ('pending', 'connected', 'needs_reauth', 'disabled')),
  token_ciphertext text,
  token_expires_at timestamptz,
  scopes           text[] not null default '{}',
  -- The voice the writing is done in: tone, audience, what never to say, the offers in season.
  brand_voice      jsonb not null default '{}'::jsonb,
  timezone         text not null default 'Africa/Cairo',
  connected_at     timestamptz,
  last_checked_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists social_accounts_ws_idx on crm.social_accounts (workspace_id, created_at desc);
create unique index if not exists social_accounts_external_idx
  on crm.social_accounts (workspace_id, platform, external_id)
  where external_id is not null;
-- The webhook has no Firebase token to scope it, so it finds the workspace by the page or the
-- Instagram account Meta names in the event.
create index if not exists social_accounts_page_idx on crm.social_accounts (page_id);
create index if not exists social_accounts_external_only_idx on crm.social_accounts (external_id);

-- A month of content for one account. One per account per month: regenerating replaces the plan,
-- it does not stack a second month on top of the first.
create table if not exists crm.social_calendars (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  account_id    text not null references crm.social_accounts(id) on delete cascade,
  month         date not null,
  status        text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  -- What the month is about: the season, the offers, the events the hotel already knows about.
  brief         jsonb not null default '{}'::jsonb,
  provider_id   text,
  model_id      text,
  generated     integer not null default 0,
  planned       integer not null default 0,
  generated_at  timestamptz,
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (account_id, month)
);
create index if not exists social_calendars_ws_idx on crm.social_calendars (workspace_id, month desc);

-- One post. Before generation it is a slot with its day, format and the pain it will answer; after
-- generation it carries the words, the design brief and the video brief; after approval it can be
-- scheduled and published.
create table if not exists crm.social_posts (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  calendar_id    text not null references crm.social_calendars(id) on delete cascade,
  account_id     text not null references crm.social_accounts(id) on delete cascade,
  position       integer not null default 0,
  slot_date      date not null,
  slot_time      text not null default '19:00',
  format         text not null default 'image'
                 check (format in ('image', 'carousel', 'reel', 'story', 'text')),
  pillar         text not null default 'pain'
                 check (pillar in ('pain', 'place', 'proof', 'offer', 'faq', 'behind')),
  -- The market pain or need from the library in socialMarket.ts that this post answers.
  pain_key       text,
  audience       text not null default 'guest' check (audience in ('guest', 'owner')),
  headline       text,
  caption        text,
  hashtags       text,
  design_brief   jsonb not null default '{}'::jsonb,
  video_brief    jsonb not null default '{}'::jsonb,
  -- A post cannot be published as an image or a reel without a picture; Meta fetches the file from a
  -- public URL, so the URL the owner attaches is what goes out.
  media_url      text,
  status         text not null default 'draft'
                 check (status in ('draft', 'in_review', 'approved', 'scheduled', 'published', 'failed', 'rejected')),
  edited         boolean not null default false,
  approved_at    timestamptz,
  approved_by    text,
  scheduled_at   timestamptz,
  published_at   timestamptz,
  external_id    text,
  error          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists social_posts_calendar_idx on crm.social_posts (calendar_id, slot_date, slot_time);
create index if not exists social_posts_queue_idx on crm.social_posts (workspace_id, status, scheduled_at);

-- What came back: a comment on a post, or a direct message. The reply is drafted, then approved,
-- then sent. A row is never sent without its own approval.
create table if not exists crm.social_replies (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  account_id         text not null references crm.social_accounts(id) on delete cascade,
  kind               text not null check (kind in ('comment', 'dm')),
  external_id        text not null,
  -- The post the comment hangs off, or the sender's scoped id on a message.
  parent_external_id text,
  author_name        text,
  author_external_id text,
  body               text,
  permalink          text,
  received_at        timestamptz not null default now(),
  draft              text,
  draft_source       text check (draft_source in ('assistant', 'human')),
  status             text not null default 'new'
                     check (status in ('new', 'drafted', 'approved', 'sent', 'ignored', 'failed')),
  sent_at            timestamptz,
  external_reply_id  text,
  error              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (account_id, external_id)
);
create index if not exists social_replies_inbox_idx on crm.social_replies (workspace_id, status, received_at desc);

-- What the account did on one day, as the Graph API reported it. One row per account per day, so a
-- month's report is an aggregate rather than a live call.
create table if not exists crm.social_metrics (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  account_id     text not null references crm.social_accounts(id) on delete cascade,
  day            date not null,
  source         text not null default 'graph' check (source in ('graph', 'manual')),
  impressions    integer,
  reach          integer,
  engagements    integer,
  followers      integer,
  profile_visits integer,
  link_clicks    integer,
  raw            jsonb not null default '{}'::jsonb,
  fetched_at     timestamptz not null default now(),
  unique (account_id, day)
);

-- Ads: read only. A campaign's numbers as the Ads Insights API reported them for a period. There is
-- no write path from this table to an ad account, on purpose: nothing here spends a client's money.
create table if not exists crm.social_ad_reads (
  id                   text primary key,
  workspace_id         text not null references crm.workspaces(id) on delete cascade,
  account_id           text not null references crm.social_accounts(id) on delete cascade,
  campaign_external_id text not null,
  name                 text,
  status               text,
  spend_minor          bigint,
  currency             text,
  impressions          bigint,
  clicks               bigint,
  results              bigint,
  result_label         text,
  period_start         date not null,
  period_end           date not null,
  fetched_at           timestamptz not null default now(),
  unique (account_id, campaign_external_id, period_start, period_end)
);
