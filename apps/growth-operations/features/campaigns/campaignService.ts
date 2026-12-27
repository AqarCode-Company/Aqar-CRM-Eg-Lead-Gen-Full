/**
 * Campaigns: the signals the composer scores, the saved ICPs, the campaign itself and the offer's
 * market sources. The scoring and the sending rules are in features/crm, so what the screen shows and
 * what it saves are the same arithmetic.
 */
import { callApi } from '@aqar/api-client';
import type { IcpProfile } from '../crm/icp';
import type { SendPolicySettings } from '../crm/sendPolicy';

/**
 * The most targets one campaign save can carry.
 *
 * The save used to slice the visible target list to this number and persist the slice, so a
 * campaign over the limit was saved with an audience that was not the one on screen and nobody
 * was told. The view now refuses the save above this number and persists the whole selection
 * below it, so the limit is a stated rule instead of a silent edit.
 */
export const MAX_CAMPAIGN_TARGETS = 1000;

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

/** A market and a place, none meaning all; the audience is drawn from it (BR-68). */
export interface AudienceScope {
  market: string;
  place: string;
}

export async function fetchCampaignSignals(scope: AudienceScope): Promise<CompanySignalsRow[]> {
  const response = await callApi<{ companies: CompanySignalsRow[] }>('campaign-signals', scope);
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

export async function saveCampaign(input: {
  id?: string;
  name: string;
  goal?: string;
  countryCode: string;
  timezone: string;
  icp: IcpProfile & { scope?: AudienceScope };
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

export interface CampaignSummary {
  id: string;
  name: string;
  status: string;
  updated_at: string;
  targets: number;
  steps: number;
}

export interface CampaignDetail {
  campaign: {
    id: string;
    name: string;
    status: string;
    country_code: string | null;
    icp: (Partial<IcpProfile> & { offer?: Partial<OfferInput>; scope?: Partial<AudienceScope> }) | null;
    settings: Partial<SendPolicySettings> | null;
  };
  steps: Array<{
    channel: CampaignStepInput['channel'];
    register: CampaignStepInput['register'];
    subject: string | null;
    body: string;
    wait_days: number;
  }>;
  targets: Array<{ company_id: string | null }>;
}

/** The campaigns that reach a company in the market and place; none means all. */
export async function fetchCampaigns(scope: AudienceScope): Promise<CampaignSummary[]> {
  const response = await callApi<{ campaigns: CampaignSummary[] }>('campaigns', scope);
  return response.campaigns ?? [];
}

export async function fetchCampaign(id: string): Promise<CampaignDetail> {
  return callApi('campaign-get', { id });
}
