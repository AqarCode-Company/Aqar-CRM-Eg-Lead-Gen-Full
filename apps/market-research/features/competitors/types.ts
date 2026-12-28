/**
 * Competitor intelligence types.
 *
 * A competitor is a market competitor of AqarCode, not a CRM company: `Company` in ./crm is a
 * prospect hotel. The two meet only through `CompetitorCompanyLink`.
 */

export type CompetitorType =
  | 'agency'
  | 'saas_local'
  | 'saas_foreign'
  | 'freelancer'
  | 'reseller'
  | 'other';
export type CompetitorClassification = 'direct' | 'indirect' | 'substitute';
export type CompetitorStatus = 'active' | 'watch' | 'archived';
export type TriState = 'yes' | 'partial' | 'no' | 'unknown';
export type Confidence = 'low' | 'medium' | 'high';
export type VerificationStatus = 'unverified' | 'verified' | 'stale';
export type FindingStatus = 'new' | 'reviewing' | 'approved' | 'rejected' | 'converted';
export type FindingKind = 'gap' | 'pain' | 'positioning' | 'opportunity';

export interface Competitor {
  id: string;
  ownerId: string;
  nameAr: string | null;
  nameEn: string | null;
  displayName: string;
  normalizedName: string;
  competitorType: CompetitorType;
  classification: CompetitorClassification;
  positioning: string | null;
  status: CompetitorStatus;
  city: string | null;
  countryCode: string | null;
  website: string | null;
  notes: string | null;
  lastVerifiedAt: Date | null;
  importBatchId: string | null;
  isDeleted: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CapabilityFlag {
  state: TriState;
  note: string | null;
}

export interface CompetitorService {
  id: string;
  ownerId: string;
  competitorId: string;
  nameAr: string | null;
  nameEn: string | null;
  category: string | null;
  description: string | null;
  targetAudience: string | null;
  deliveryModel: string | null;
  markets: string[];
  features: string[];
  differentiators: string | null;
  pricingModel: string | null;
  capabilityFlags: Record<string, CapabilityFlag>;
  sourceUrl: string | null;
  verifiedAt: Date | null;
  sortOrder: number;
}

export interface CompetitorPricingObservation {
  id: string;
  ownerId: string;
  competitorId: string;
  serviceId: string | null;
  pricingModel: string | null;
  packageName: string | null;
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
  billingPeriod: string | null;
  conditions: string | null;
  rawText: string | null;
  sourceUrl: string | null;
  observedAt: Date | null;
  verificationStatus: VerificationStatus;
  /** The page shows other figures than when a person last looked. */
  pageChanged: boolean;
  pageGone: boolean;
}

export interface CompetitorDigitalPresence {
  id: string;
  competitorId: string;
  websiteStatus: string;
  hasBookingEngine: TriState;
  onlinePayment: TriState;
  partialPayment: TriState;
  guestPortal: TriState;
  mobileApp: TriState;
  channelManager: TriState;
  social: Record<string, string>;
  seoNotes: string | null;
  mobileNotes: string | null;
  bookingFlowNotes: string | null;
  sourceUrl: string | null;
  observedAt: Date | null;
}

export interface CompetitorMarketPresence {
  id: string;
  competitorId: string;
  countryId: string | null;
  governorateId: string | null;
  cityId: string | null;
  areaId: string | null;
  businessSegment: string | null;
  propertyCategory: string | null;
  customerSegment: string | null;
  sourceUrl: string | null;
  observedAt: Date | null;
}

export interface CompetitorTechClaim {
  id: string;
  competitorId: string;
  claim: string;
  category: string | null;
  sourceUrl: string;
  observedAt: Date | null;
  confidence: Confidence;
}

export interface CompetitorReview {
  id: string;
  competitorId: string;
  platform: string;
  rating: number | null;
  reviewCount: number | null;
  reviewDate: Date | null;
  reviewUrl: string | null;
  positiveThemes: string[];
  negativeThemes: string[];
  painPoints: string[];
  notes: string | null;
  observedAt: Date | null;
}

export interface CompetitorCompanyLink {
  id: string;
  companyId: string;
  companyName: string;
  relationshipType: string;
  confidence: Confidence;
  notes: string | null;
}

export interface CompetitorEvidence {
  id: string;
  url: string;
  title: string | null;
  sourceType: string | null;
  fetchedAt: Date | null;
}

export interface CompetitorFinding {
  id: string;
  ownerId: string;
  kind: FindingKind;
  title: string;
  detail: string | null;
  competitorId: string | null;
  companyId: string | null;
  suggestedService: string | null;
  evidenceSourceIds: string[];
  confidence: Confidence;
  status: FindingStatus;
  convertedOpportunityId: string | null;
  reviewedAt: Date | null;
  createdAt: Date | null;
}

export interface MarketNeed {
  id: string;
  need: string;
  requestedBy: string | null;
  evidenceQuote: string | null;
  /** The evidence source the need was recorded from; null when it was typed in by hand. */
  sourceId?: string | null;
  coveredBy: string | null;
  gap: string | null;
  severity: 'low' | 'medium' | 'high';
  status: 'open' | 'covered' | 'dropped';
}

export interface MarketPain {
  id: string;
  pain: string;
  quote: string | null;
  /** The evidence source the pain was recorded from; null when it was typed in by hand. */
  sourceId?: string | null;
  sourceType: string | null;
  occurrences: number;
  costImpact: string | null;
  ourAnswer: string | null;
}

export interface CompetitorMarket {
  id: string;
  nameAr: string;
  nameEn: string;
  level: string;
}

export interface CompetitorDetail {
  competitor: Competitor;
  services: CompetitorService[];
  marketPresence: CompetitorMarketPresence[];
  /** The markets it works in (BR-71); none means it is listed under every market. */
  markets: CompetitorMarket[];
  digitalPresence: CompetitorDigitalPresence | null;
  techClaims: CompetitorTechClaim[];
  pricingObservations: CompetitorPricingObservation[];
  reviews: CompetitorReview[];
  companyLinks: CompetitorCompanyLink[];
  findings: CompetitorFinding[];
  evidence: CompetitorEvidence[];
}

export interface CompetitorOverview {
  totals: {
    competitors: number;
    byStatus: Record<string, number>;
    byType: Record<string, number>;
    byClassification: Record<string, number>;
  };
  freshness: { neverVerified: number; verifiedLast30Days: number; staleOver90Days: number };
  records: {
    services: number;
    pricingObservations: number;
    evidenceSources: number;
    companyLinks: number;
  };
  findings: { byStatus: Record<string, number> };
  openNeeds: { bySeverity: Record<string, number> };
  recentlyUpdated: Array<{
    id: string;
    displayName: string;
    status: string;
    competitorType: string;
    updatedAt: string;
  }>;
}

export interface CompetitorComparisonColumn {
  id: string;
  name: string;
  competitorType: string | null;
  classification: string | null;
  status: string | null;
  services: string[];
  capabilities: Record<string, CapabilityFlag>;
  markets: string[];
  pricing: Array<{
    serviceId: string | null;
    pricingModel: string | null;
    amountMin: number | null;
    amountMax: number | null;
    currency: string | null;
    billingPeriod: string | null;
    rawText: string | null;
    observedAt: string | null;
    verificationStatus: string | null;
  }>;
  digitalPresence: CompetitorDigitalPresence | null;
  reviews: { observations: number; averageRating: number | null; reviewCount: number | null } | null;
  missing: string[];
}

export interface MarketInsights {
  needs: MarketNeed[];
  pains: MarketPain[];
  findings: CompetitorFinding[];
  coverage: {
    openNeeds: number;
    pains: number;
    openFindings: number;
    convertedFindings: number;
  };
}
