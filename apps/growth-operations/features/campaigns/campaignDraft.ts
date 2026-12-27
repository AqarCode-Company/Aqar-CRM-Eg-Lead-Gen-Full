import { DEFAULT_ICP, type Channel, type IcpProfile } from '../crm/icp';
import { DEFAULT_SEND_POLICY, type SendPolicySettings } from '../crm/sendPolicy';
import type { CampaignDetail, CampaignStepInput, OfferInput } from './campaignService';

/**
 * The channel a company is saved under, and the address that channel uses.
 *
 * The address follows the channel: a WhatsApp or call target that carried the email would reach
 * the queue with an address nobody can dial.
 */
export function targetReach(
  channels: Channel[],
  company: { email: string | null; phone: string | null },
): { channel: Channel; address: string | null } {
  const channel = channels[0] ?? 'email';
  return { channel, address: (channel === 'email' ? company.email : company.phone) || null };
}

export interface CampaignForm {
  name: string;
  countryCode: string;
  profile: IcpProfile;
  settings: SendPolicySettings;
  offer: OfferInput;
  steps: CampaignStepInput[];
  targetIds: string[];
}

export const EMPTY_STEP: CampaignStepInput = { channel: 'email', register: 'casual', subject: '', body: '', waitDays: 3 };

export function emptyCampaignForm(): CampaignForm {
  return {
    name: '',
    countryCode: 'EG',
    profile: DEFAULT_ICP,
    settings: DEFAULT_SEND_POLICY,
    offer: { percent: 0, rationale: '', sourceIds: [] },
    steps: [EMPTY_STEP],
    targetIds: [],
  };
}

/** A stored campaign as the composer's own fields. The offer is stored inside the profile. */
export function campaignFormOf(detail: CampaignDetail): CampaignForm {
  const blank = emptyCampaignForm();
  const { offer, ...profile } = detail.campaign.icp ?? {};
  return {
    name: detail.campaign.name,
    countryCode: detail.campaign.country_code ?? blank.countryCode,
    profile: { ...blank.profile, ...profile },
    settings: { ...blank.settings, ...detail.campaign.settings },
    offer: { ...blank.offer, ...offer },
    steps: detail.steps.length
      ? detail.steps.map((step) => ({
          channel: step.channel,
          register: step.register,
          subject: step.subject ?? '',
          body: step.body,
          waitDays: step.wait_days,
        }))
      : blank.steps,
    // A target whose company was deleted since comes back without an id.
    targetIds: detail.targets.map((target) => target.company_id).filter((id): id is string => Boolean(id)),
  };
}

/**
 * The owner's hand edits that turn the profile's own list into the stored one: what he added on top
 * of it, and what he took out of it.
 */
export function listEdits(suggestedIds: string[], storedIds: string[]): { added: Set<string>; removed: Set<string> } {
  const stored = new Set(storedIds);
  return { added: stored, removed: new Set(suggestedIds.filter((id) => !stored.has(id))) };
}
