create table crm.api_ingress_rate_limits (
  action text not null check (action in (
    'api-db',
    'api-email-send',
    'api-sheets-fetch',
    'api-channel-feed',
    'api-webhook-meta',
    'api-webhook-resend',
    'api-social-oauth',
    'api-social-data-deletion',
    'api-cron-social',
    'api-health',
    'api-v1-openapi',
    'api-global'
  )),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  request_count integer not null check (request_count > 0),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (action, ip_hash, window_start)
);

create index api_ingress_rate_limits_expires_idx
  on crm.api_ingress_rate_limits (expires_at);

revoke all on table crm.api_ingress_rate_limits from public;
