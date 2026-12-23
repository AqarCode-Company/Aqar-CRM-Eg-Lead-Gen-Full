/**
 * The social service's calls, in one place.
 *
 * Every call goes through the same authenticated data API as the rest of the CRM, under the
 * `social-*` actions, so there is no second function to deploy and no second place to authenticate.
 */
import { callApi } from '@aqar/api-client';

export type SocialPlatform = 'facebook_page' | 'instagram_business';
export type PostStatus = 'draft' | 'in_review' | 'approved' | 'scheduled' | 'published' | 'failed' | 'rejected';

export interface BrandVoice {
  tone?: string;
  audience?: string;
  avoid?: string[];
  facts?: string[];
}

export interface SocialAccount {
  id: string;
  companyId: string | null;
  companyName: string | null;
  platform: SocialPlatform;
  externalId: string | null;
  pageId: string | null;
  displayName: string | null;
  status: 'pending' | 'connected' | 'needs_reauth' | 'disabled';
  hasToken: boolean;
  tokenExpiresAt: string | null;
  scopes: string[];
  brandVoice: BrandVoice;
  timezone: string;
  connectedAt: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
  published?: number;
  inbox?: number;
}

export interface SocialAccountsResponse {
  accounts: SocialAccount[];
  encryptionConfigured: boolean;
  requiredScopes: string[];
  oauthConfigured: boolean;
  graphVersion: string;
}

export interface MarketPain {
  title: string;
  quote: string;
  source: string;
  answer: string;
}

export interface SocialPost {
  id: string;
  calendarId: string;
  accountId: string;
  position: number;
  date: string;
  time: string;
  format: 'image' | 'carousel' | 'reel' | 'story' | 'text';
  pillar: 'pain' | 'place' | 'proof' | 'offer' | 'faq' | 'behind';
  painKey: string | null;
  pain: MarketPain | null;
  audience: 'guest' | 'owner';
  headline: string | null;
  caption: string | null;
  hashtags: string | null;
  designBrief: { palette?: string; layout?: string; overlayText?: string; assetNote?: string };
  videoBrief: { hook?: string; shots?: string[]; onScreenText?: string[]; voiceover?: string; durationSeconds?: number };
  mediaUrl: string | null;
  status: PostStatus;
  edited: boolean;
  approvedAt: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalId: string | null;
  error: string | null;
}

export interface SocialCalendar {
  id: string;
  account_id: string;
  month: string;
  status: 'draft' | 'approved' | 'archived';
  brief: { season?: string; offers?: string[]; events?: string[]; notes?: string };
  generated: number;
  planned: number;
  display_name: string | null;
  platform: SocialPlatform;
  company_name: string | null;
  approved: number;
  published: number;
  created_at: string;
}

export interface SocialCalendarDetail {
  calendar: SocialCalendar & { brand_voice: BrandVoice; timezone: string };
  posts: SocialPost[];
}

export interface SocialReply {
  id: string;
  account_id: string;
  kind: 'comment' | 'dm' | 'text' | 'image' | 'video' | 'audio' | 'document' | 'sticker' | 'location';
  external_id: string;
  parent_external_id: string | null;
  author_name: string | null;
  author_external_id: string | null;
  body: string | null;
  permalink: string | null;
  received_at: string;
  draft: string | null;
  draft_source: 'assistant' | 'human' | null;
  status: 'new' | 'drafted' | 'approved' | 'sent' | 'ignored' | 'failed';
  sent_at: string | null;
  error: string | null;
  display_name: string | null;
  platform: SocialPlatform;
  /** WhatsApp only: when the 24-hour service window closes. Null on the other channels. */
  window_expires_at?: string | null;
  /** Which channel carried it: facebook, instagram, whatsapp, telegram. */
  channel?: string;
}

export interface SocialReport {
  month: string;
  from: string;
  to: string;
  posts: Array<{ status: string; format: string; count: number }>;
  replies: { received: number; sent: number; ignored: number; waiting: number; median_minutes: number | null };
  metrics: { impressions: number; reach: number; engagements: number; profile_visits: number; days: number };
  ads: { spend_minor: number; impressions: number; clicks: number; results: number; campaigns: number };
  gaps: string[];
}

export async function fetchAccounts(): Promise<SocialAccountsResponse> {
  return callApi<SocialAccountsResponse>('social-accounts', {});
}

export async function saveAccount(input: {
  id?: string;
  platform: SocialPlatform;
  companyId?: string | null;
  displayName?: string | null;
  timezone?: string;
  brandVoice?: BrandVoice;
}): Promise<{ account: SocialAccount }> {
  return callApi('social-account-save', input);
}

export async function connectAccount(id: string, token: string, externalId: string): Promise<{ account: SocialAccount }> {
  return callApi('social-account-connect', { id, token, externalId });
}

export async function disconnectAccount(id: string): Promise<{ disconnected: boolean }> {
  return callApi('social-account-disconnect', { id });
}

export async function oauthStart(id: string): Promise<{ url: string }> {
  return callApi('social-oauth-start', { id, redirectBase: window.location.origin });
}

export async function fetchCalendars(accountId?: string): Promise<SocialCalendar[]> {
  const response = await callApi<{ calendars: SocialCalendar[] }>('social-calendars', { accountId: accountId ?? null });
  return response.calendars ?? [];
}

export async function fetchCalendar(id: string): Promise<SocialCalendarDetail> {
  return callApi('social-calendar-get', { id });
}

export async function createCalendar(input: {
  accountId: string;
  month: string;
  audience: 'guest' | 'owner';
  perWeek: number;
  brief: { season?: string; offers?: string[]; events?: string[]; notes?: string };
}): Promise<SocialCalendarDetail> {
  return callApi('social-calendar-create', input);
}

export async function generateStep(id: string, batch = 2): Promise<{
  calendarId: string;
  planned: number;
  generated: number;
  finished: boolean;
  failed: number;
  failures?: Array<{ id: string; date: string; code: string; error: string }>;
}> {
  return callApi('social-generate-step', { id, batch });
}

export async function updatePost(input: {
  id: string;
  headline?: string;
  caption?: string;
  hashtags?: string;
  mediaUrl?: string;
  designBrief?: Record<string, unknown>;
  videoBrief?: Record<string, unknown>;
  date?: string;
  time?: string;
}): Promise<{ post: SocialPost }> {
  return callApi('social-post-update', input);
}

export async function approvePosts(input: { id?: string; ids?: string[]; calendarId?: string }): Promise<{
  approved: string[];
  refused: Array<{ id: string; reason: string }>;
  count: number;
}> {
  return callApi('social-post-approve', input);
}

export async function rejectPost(id: string, reason?: string): Promise<{ rejected: boolean }> {
  return callApi('social-post-reject', { id, reason });
}

export async function schedulePost(id: string, offsetMinutes: number): Promise<{ scheduled: boolean; at: string }> {
  return callApi('social-post-schedule', { id, offsetMinutes });
}

export async function publishPost(id: string): Promise<{ published: boolean; externalId: string }> {
  return callApi('social-publish', { id });
}

export async function tick(limit = 3): Promise<{ published: string[]; failed: Array<{ id: string; error: string }>; stillScheduled: number }> {
  return callApi('social-tick', { limit });
}

export async function fetchReplies(status?: string): Promise<{ replies: SocialReply[]; counts: Array<{ status: string; count: number }> }> {
  return callApi('social-replies', { status: status ?? null });
}

export async function syncReplies(accountId: string): Promise<{ added: number; checkedPosts: number }> {
  return callApi('social-replies-sync', { accountId });
}

export async function draftReply(id: string): Promise<{ draft: string }> {
  return callApi('social-reply-draft', { id });
}

export async function saveReplyDraft(id: string, draft: string): Promise<{ draft: string }> {
  return callApi('social-reply-save', { id, draft });
}

export async function sendReply(id: string, draft?: string): Promise<{ sent: boolean; externalId: string | null }> {
  return callApi('social-reply-send', { id, draft });
}

export async function ignoreReply(id: string): Promise<{ ignored: boolean }> {
  return callApi('social-reply-ignore', { id });
}

export async function syncMetrics(accountId: string, month: string): Promise<{ days: number; from: string; to: string }> {
  return callApi('social-metrics-sync', { accountId, month });
}

export async function syncAds(accountId: string, adAccountId: string, month: string): Promise<{ campaigns: number }> {
  return callApi('social-ads-sync', { accountId, adAccountId, month });
}

export async function fetchReport(accountId: string, month: string): Promise<SocialReport> {
  return callApi('social-report', { accountId, month });
}
