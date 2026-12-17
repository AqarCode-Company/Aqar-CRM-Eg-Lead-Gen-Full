/**
 * Channel sync. A property pastes the calendar address Booking, Airbnb or Expedia gave it, and the
 * CRM reads which nights are already sold there. In the other direction the CRM publishes one feed
 * of its own, whose address the property pastes into the channel.
 */
import { callApi } from './pgClient';

export type ChannelCode = 'booking' | 'airbnb' | 'expedia' | 'other';

export interface ChannelFeed {
  id: string;
  channel: ChannelCode;
  listingName: string;
  direction: 'in' | 'out';
  icsUrl: string | null;
  lastSyncedAt: string | null;
  lastStatus: 'new' | 'ok' | 'failed';
  lastError: string | null;
  companyId: string | null;
  companyName: string | null;
  takenNights: number;
  upcomingNights: string[];
  /** The path of the feed we publish; the screen turns it into an address on its own host. */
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
}

export async function fetchChannelFeeds(signal?: AbortSignal): Promise<ChannelOverview> {
  const response = await callApi<ChannelOverview>('channel-feeds', {}, signal);
  return {
    feeds: response.feeds ?? [],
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
