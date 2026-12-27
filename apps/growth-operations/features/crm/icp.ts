/**
 * Who this campaign should be talking to, as a pure function.
 *
 * The profile is the owner's to change: which kinds of property, which regions, and how high a
 * score has to be before a company is worth contacting. What is not his to change is arithmetic,
 * so the same company always scores the same way and the target list can be explained line by line
 * — every point a company gets carries the reason it got it.
 *
 * The signals are the ones his data actually holds: the property type, the region, whether the
 * site is alive or only a listing page, whether there is a phone that parses to a number, whether
 * there is an email, and the Google rating and review count that came in with the import notes.
 * There is no room count in the data, so nothing here depends on one.
 */

export type Channel = 'email' | 'whatsapp' | 'call';
export type Tier = 'A' | 'B' | 'C';

export interface IcpProfile {
  /** Property types worth contacting, as the data spells them in Arabic. Empty means all types. */
  propertyTypes: string[];
  /** Regions worth contacting. Empty means anywhere. */
  regions: string[];
  /** The lowest tier that goes into the campaign. */
  minTier: Tier;
}

/**
 * The default profile: independent hotels, resorts and guesthouses, anywhere he has them.
 * Hostels, furnished flats and the odd chalet or cruise are left out until he says otherwise.
 */
export const DEFAULT_ICP: IcpProfile = {
  propertyTypes: [
    'فندق',
    'منتجع',
    'بوتيك',
    'شقق فندقية',
    'بيت ضيافة',
    'جست هاوس',
    'كامب / لودج',
    'مخيم / لودج',
    'قرية سياحية',
  ],
  regions: [],
  minTier: 'B',
};

export interface CompanySignals {
  propertyType: string | null;
  regionLabel: string | null;
  websiteStatus: string;
  hasWebsite: boolean;
  /** True only when the phone parses to a number after normalisation, not when the field is full. */
  phoneUsable: boolean;
  email: string | null;
  googleRating: number | null;
  reviewCount: number | null;
}

export type IcpReason =
  | 'type_match'
  | 'type_outside_profile'
  | 'website_active'
  | 'website_ota_only'
  | 'website_outdated'
  | 'website_none'
  | 'rating_high'
  | 'rating_good'
  | 'reviews_many'
  | 'reviews_some'
  | 'has_email'
  | 'has_phone'
  | 'region_match'
  | 'no_channel';

export interface IcpReasonEntry {
  code: IcpReason;
  points: number;
  /** The value behind the points, so the line reads "تقييم Google 4.6". */
  detail?: string | number;
}

export interface IcpVerdict {
  tier: Tier;
  score: number;
  /** Outside the profile: not contacted, whatever the score. */
  excluded: boolean;
  channels: Channel[];
  reasons: IcpReasonEntry[];
}

/**
 * The rating and review count that came in with the import, from the notes field.
 *
 * Two wordings are read: the older notes say `تقييم Google: 4.2`, and the import screen writes
 * `Google: التقييم 4.2`.
 */
export function parseGoogleSignals(notes: string | null | undefined): {
  googleRating: number | null;
  reviewCount: number | null;
} {
  const text = notes ?? '';
  const rating = /(?:تقييم\s*Google\s*:|Google\s*:\s*التقييم)\s*([0-9]+(?:\.[0-9]+)?)/i.exec(text);
  const reviews = /\(([0-9][0-9,]*)\s*مراجعة\)/.exec(text);
  return {
    googleRating: rating ? Number(rating[1]) : null,
    reviewCount: reviews ? Number(reviews[1]?.replaceAll(',', '')) : null,
  };
}

/** Which channels can reach this company, in the order they should be tried. */
export function channelsFor(signals: CompanySignals): Channel[] {
  const channels: Channel[] = [];
  if (signals.email && signals.email.includes('@')) channels.push('email');
  if (signals.phoneUsable) {
    channels.push('whatsapp');
    channels.push('call');
  }
  return channels;
}

/**
 * Score one company against the profile. Every point is explained, and a company with no way to
 * reach it is never in tier A or B, however good it looks on paper.
 */
export function scoreCompany(signals: CompanySignals, profile: IcpProfile = DEFAULT_ICP): IcpVerdict {
  const reasons: IcpReasonEntry[] = [];
  const type = (signals.propertyType ?? '').trim();
  const typeMatches =
    profile.propertyTypes.length === 0 || (type !== '' && profile.propertyTypes.includes(type));
  const regionMatches =
    profile.regions.length === 0 ||
    (signals.regionLabel !== null && profile.regions.includes(signals.regionLabel.trim()));

  if (!typeMatches || !regionMatches) {
    reasons.push({
      code: 'type_outside_profile',
      points: 0,
      detail: !typeMatches ? type || '(بلا نوع)' : signals.regionLabel ?? '',
    });
    return { tier: 'C', score: 0, excluded: true, channels: channelsFor(signals), reasons };
  }
  reasons.push({ code: 'type_match', points: 25, detail: type });

  let score = 25;
  if (signals.websiteStatus === 'active' && signals.hasWebsite) {
    score += 10;
    reasons.push({ code: 'website_active', points: 10 });
  } else if (signals.websiteStatus === 'ota_only') {
    // A company that lives on the listing sites has no direct channel of its own: worth more to us.
    score += 12;
    reasons.push({ code: 'website_ota_only', points: 12 });
  } else if (signals.websiteStatus === 'outdated') {
    score += 8;
    reasons.push({ code: 'website_outdated', points: 8 });
  } else {
    score += 3;
    reasons.push({ code: 'website_none', points: 3 });
  }

  if (signals.googleRating !== null && signals.googleRating >= 4.5) {
    score += 15;
    reasons.push({ code: 'rating_high', points: 15, detail: signals.googleRating });
  } else if (signals.googleRating !== null && signals.googleRating >= 4.0) {
    score += 10;
    reasons.push({ code: 'rating_good', points: 10, detail: signals.googleRating });
  }
  if (signals.reviewCount !== null && signals.reviewCount >= 500) {
    score += 10;
    reasons.push({ code: 'reviews_many', points: 10, detail: signals.reviewCount });
  } else if (signals.reviewCount !== null && signals.reviewCount >= 100) {
    score += 5;
    reasons.push({ code: 'reviews_some', points: 5, detail: signals.reviewCount });
  }

  const channels = channelsFor(signals);
  if (signals.email && signals.email.includes('@')) {
    score += 25;
    reasons.push({ code: 'has_email', points: 25 });
  } else if (signals.phoneUsable) {
    score += 20;
    reasons.push({ code: 'has_phone', points: 20 });
  } else {
    reasons.push({ code: 'no_channel', points: 0 });
    return { tier: 'C', score: 0, excluded: true, channels, reasons };
  }
  if (profile.regions.length > 0 && signals.regionLabel) {
    score += 10;
    reasons.push({ code: 'region_match', points: 10, detail: signals.regionLabel });
  }

  const tier: Tier = score >= 70 ? 'A' : score >= 55 ? 'B' : 'C';
  return { tier, score, excluded: false, channels, reasons };
}

const TIER_ORDER: Record<Tier, number> = { A: 0, B: 1, C: 2 };

/** Whether a verdict is in the campaign at the profile's floor. */
export function isInTargetList(verdict: IcpVerdict, profile: IcpProfile = DEFAULT_ICP): boolean {
  return !verdict.excluded && TIER_ORDER[verdict.tier] <= TIER_ORDER[profile.minTier];
}

/** Counts for the screen: how many of each tier, and how many can be reached by each channel. */
export function summariseTargets(
  verdicts: IcpVerdict[],
  profile: IcpProfile = DEFAULT_ICP,
): { inList: number; tierA: number; tierB: number; tierC: number; excluded: number; email: number; whatsapp: number; call: number } {
  let inList = 0;
  let tierA = 0;
  let tierB = 0;
  let tierC = 0;
  let excluded = 0;
  let email = 0;
  let whatsapp = 0;
  let call = 0;
  for (const verdict of verdicts) {
    if (verdict.excluded) excluded += 1;
    if (verdict.tier === 'A') tierA += 1;
    else if (verdict.tier === 'B') tierB += 1;
    else tierC += 1;
    if (isInTargetList(verdict, profile)) inList += 1;
    if (!verdict.excluded) {
      if (verdict.channels.includes('email')) email += 1;
      if (verdict.channels.includes('whatsapp')) whatsapp += 1;
      if (verdict.channels.includes('call')) call += 1;
    }
  }
  return { inList, tierA, tierB, tierC, excluded, email, whatsapp, call };
}
