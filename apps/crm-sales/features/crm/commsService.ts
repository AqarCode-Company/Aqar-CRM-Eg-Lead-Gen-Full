/**
 * The customer timeline, read and written through the app's own API.
 *
 * A message the email agent ingested and a summary he writes himself land in the same table, so the
 * company page shows one history in one order.
 */
import { callApi } from '@aqar/api-client';

export type CommsChannel = 'email' | 'whatsapp' | 'call' | 'sms' | 'note';
export type CommsDirection = 'in' | 'out';

export interface CommsEvent {
  id: string;
  external_id: string | null;
  channel: CommsChannel;
  direction: CommsDirection;
  kind: 'message' | 'summary' | 'note';
  occurred_at: string;
  company_id: string | null;
  contact_id: string | null;
  address: string | null;
  subject: string | null;
  body: string;
  source: 'email_agent' | 'manual' | 'call' | 'campaign' | 'import';
  campaign_id: string | null;
}

export async function fetchCompanyTimeline(companyId: string): Promise<CommsEvent[]> {
  const response = await callApi<{ events: CommsEvent[] }>('comms-timeline', { companyId });
  return response.events ?? [];
}

export async function logInteraction(input: {
  companyId: string;
  channel: CommsChannel;
  direction: CommsDirection;
  body: string;
  subject?: string;
  kind?: 'message' | 'summary' | 'note';
  occurredAt?: string;
}): Promise<{ id: string }> {
  return callApi('comms-log', input);
}
