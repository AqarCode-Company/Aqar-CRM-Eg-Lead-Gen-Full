/**
 * Campaigns: the signals the composer scores, the saved ICPs, the campaign itself and the offer's
 * market sources. The scoring and the sending rules stay in src/lib, so what the screen shows and
 * what it saves are the same arithmetic.
 */
import { callApi } from '@aqar/api-client';
import type { IcpProfile } from '../crm/icp';
import type { SendPolicySettings } from '../crm/sendPolicy';

export interface CompanySignalsRow {
  id: string;
  name_ar: string | null;
  property_type: string | null;
  region_label: string | null;
  website_status: string;
  website: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export interface IcpProfileRecord {
  id: string;
  name: string;
  profile: IcpProfile;
  created_at: string;
  updated_at: string;
}

export interface CampaignStepInput {
  channel: 'email' | 'whatsapp' | 'call';
  register: 'casual' | 'formal';
  subject: string;
  body: string;
  waitDays: number;
}

export interface CampaignTargetInput {
  companyId: string;
  channel: 'email' | 'whatsapp' | 'call';
  address: string | null;
  tier: 'A' | 'B' | 'C';
  score: number;
  reasons: unknown[];
}

export interface OfferInput {
  percent: number;
  rationale: string;
  sourceIds: string[];
}

export interface OfferSource {
  id: string;
  competitor: string;
  package_name: string | null;
  amount_min: string | null;
  amount_max: string | null;
  currency: string | null;
  billing_period: string | null;
  source_url: string | null;
  observed_at: string;
  verification_status: string;
}

export async function fetchCampaignSignals(): Promise<CompanySignalsRow[]> {
  const response = await callApi<{ companies: CompanySignalsRow[] }>('campaign-signals', {});
  return response.companies ?? [];
}

export async function fetchIcpProfiles(): Promise<IcpProfileRecord[]> {
  const response = await callApi<{ profiles: IcpProfileRecord[] }>('icp-profiles', {});
  return response.profiles ?? [];
}

export async function saveIcpProfile(input: { id?: string; name: string; profile: IcpProfile }): Promise<IcpProfileRecord> {
  const response = await callApi<{ profile: IcpProfileRecord }>('icp-profile-save', input);
  return response.profile;
}

export async function deleteIcpProfile(id: string): Promise<void> {
  await callApi('icp-profile-delete', { id });
}

export async function saveCampaign(input: {
  id?: string;
  name: string;
  goal?: string;
  countryCode: string;
  timezone: string;
  icp: IcpProfile;
  settings: SendPolicySettings;
  offer: OfferInput;
  steps: CampaignStepInput[];
  targets: CampaignTargetInput[];
}): Promise<{ id: string; steps: number; targets: number }> {
  return callApi('campaign-save', input);
}

export async function approveCampaign(id: string): Promise<{ id: string; status: string; steps: number; targets: number }> {
  return callApi('campaign-approve', { id });
}

export async function fetchOfferSources(): Promise<OfferSource[]> {
  const response = await callApi<{ sources: OfferSource[] }>('offer-sources', {});
  return response.sources ?? [];
}
