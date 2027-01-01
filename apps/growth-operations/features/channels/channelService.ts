/**
 * Channel sync. A property pastes the calendar address Booking, Airbnb or Expedia gave it, and the
 * CRM reads which nights are already sold there. In the other direction the CRM publishes one feed
 * of its own, whose address the property pastes into the channel.
 */
import { callApi } from '@aqar/api-client';

export type ChannelCode = 'booking' | 'airbnb' | 'expedia' | 'other';

export interface ChannelFeed {
  id: string;
  channel: ChannelCode;
  listingName: string;
  direction: 'in' | 'out';
  icsUrl: string | null;
  lastSyncedAt: string | null;
  /** When the feed was last attempted, whatever the outcome; null when it has never been tried. */
  lastAttemptAt: string | null;
  /** Consecutive failed attempts. Back to zero after a success. */
  failureCount: number;
  /** When the scheduled run will try this feed again; null when nothing is scheduled. */
  nextRetryAt: string | null;
  lastStatus: 'new' | 'ok' | 'failed';
  lastError: string | null;
  companyId: string | null;
  companyName: string | null;
  takenNights: number;
  upcomingNights: string[];
  /** True when a hashed outbound bearer is configured; the raw value is never listed. */
  hasOutToken: boolean;
  /** A raw bearer path is returned only by create/rotate and held in client memory. */
  outPath: string | null;
}

export interface ChannelOverview {
  feeds: ChannelFeed[];
  staleAfterMinutes: number;
  serverTime: string;
  appUrlConfigured: boolean;
}

export interface SyncResult {
  id: string;
  ok: boolean;
  error?: string;
  added: string[];
  removed: string[];
  taken: number;
  syncedAt?: string;
  /** How many attempts in a row have failed, when this one did. */
  failureCount?: number;
  /** When the scheduled run will try again, when this attempt failed. */
  retryAt?: string | null;
}

export async function fetchChannelFeeds(signal?: AbortSignal): Promise<ChannelOverview> {
  const response = await callApi<ChannelOverview>('channel-feeds', {}, signal);
  return {
    feeds: (response.feeds ?? []).map((feed) => ({
      ...feed,
      hasOutToken: feed.hasOutToken ?? Boolean(feed.outPath),
      outPath: feed.outPath ?? null,
      lastAttemptAt: feed.lastAttemptAt ?? null,
      failureCount: feed.failureCount ?? 0,
      nextRetryAt: feed.nextRetryAt ?? null,
    })),
    staleAfterMinutes: response.staleAfterMinutes ?? 180,
    serverTime: response.serverTime ?? new Date().toISOString(),
    appUrlConfigured: response.appUrlConfigured ?? false,
  };
}

export async function addChannelFeed(input: {
  channel: ChannelCode;
  listingName: string;
  direction: 'in' | 'out';
  icsUrl?: string | null;
  companyId?: string | null;
}): Promise<{ id: string; outPath: string | null }> {
  return callApi('channel-feed-add', input);
}

export async function removeChannelFeed(id: string): Promise<{ removed: string }> {
  return callApi('channel-feed-remove', { id });
}

export async function rotateChannelFeedToken(id: string): Promise<{ id: string; outPath: string }> {
  return callApi('channel-feed-rotate', { id });
}

export async function syncChannelFeed(id: string): Promise<SyncResult> {
  return callApi('channel-feed-sync', { id });
}
