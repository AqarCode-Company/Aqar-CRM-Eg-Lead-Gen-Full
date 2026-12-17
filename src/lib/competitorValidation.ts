import { z } from 'zod';

/**
 * Validation for the competitor intelligence module.
 *
 * Shapes follow db/migrations/0001_competitor_intelligence.sql. Competitors are market
 * competitors, not CRM companies; the only link to a company is an explicit
 * competitorCompanyLinks row, validated here as well.
 *
 * Rules that matter for the data this module imports:
 * - A competitor needs at least one name. Arabic is canonical, English is optional and falls back
 *   to Arabic in the interface.
 * - A capability or presence flag is tri-state plus unknown, never a bare boolean, because the
 *   research says "جزئي" and "غير معلن" as often as "نعم".
 * - A price observation keeps the raw text it was read from and only carries a numeric range when
 *   the range was explicit. amountMin must not exceed amountMax.
 * - A finding is a recommendation; converting it into a real opportunity is a separate action.
 */

const idRegex = /^[a-zA-Z0-9_-]+$/;
const id = z.string().min(1).max(128).regex(idRegex);
const optionalId = id.nullable().optional();
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const url = (max = 500) => z.string().trim().url().max(max).nullable().optional();

export const competitorTypeSchema = z.enum([
  'agency',
  'saas_local',
  'saas_foreign',
  'freelancer',
  'reseller',
  'other',
]);
export const competitorClassificationSchema = z.enum(['direct', 'indirect', 'substitute']);
export const competitorStatusSchema = z.enum(['active', 'watch', 'archived']);
export const triStateSchema = z.enum(['yes', 'partial', 'no', 'unknown']);
export const confidenceSchema = z.enum(['low', 'medium', 'high']);
export const verificationStatusSchema = z.enum(['unverified', 'verified', 'stale']);
export const findingStatusSchema = z.enum(['new', 'reviewing', 'approved', 'rejected', 'converted']);

export const competitorSchema = z
  .object({
    nameAr: text(200),
    nameEn: text(200),
    displayName: text(200),
    competitorType: competitorTypeSchema.default('other'),
    classification: competitorClassificationSchema.default('direct'),
    positioning: text(2000),
    status: competitorStatusSchema.default('active'),
    city: text(120),
    countryCode: z.string().trim().length(2).nullable().optional(),
    website: url(400),
    notes: text(4000),
    lastVerifiedAt: z.coerce.date().nullable().optional(),
  })
  .refine((value) => Boolean(value.nameAr?.trim() || value.nameEn?.trim() || value.displayName?.trim()), {
    message: 'Competitor name in Arabic or English is required',
    path: ['nameAr'],
  });

export const competitorServiceSchema = z.object({
  competitorId: id,
  nameAr: text(200),
  nameEn: text(200),
  category: text(120),
  description: text(4000),
  targetAudience: text(400),
  deliveryModel: text(200),
  markets: z.array(z.string().trim().min(1).max(120)).max(40).default([]),
  features: z.array(z.string().trim().min(1).max(200)).max(60).default([]),
  differentiators: text(2000),
  pricingModel: text(120),
  capabilityFlags: z.record(z.string().max(60), triStateSchema).default({}),
  sourceUrl: url(),
  verifiedAt: z.coerce.date().nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const competitorMarketPresenceSchema = z.object({
  competitorId: id,
  countryId: optionalId,
  governorateId: optionalId,
  cityId: optionalId,
  areaId: optionalId,
  businessSegment: text(120),
  propertyCategory: text(120),
  customerSegment: text(120),
  sourceUrl: url(),
  observedAt: z.coerce.date().optional(),
});

export const competitorDigitalPresenceSchema = z.object({
  competitorId: id,
  websiteStatus: z.enum(['none', 'outdated', 'active', 'ota_only', 'unknown']).default('unknown'),
  hasBookingEngine: triStateSchema.default('unknown'),
  onlinePayment: triStateSchema.default('unknown'),
  partialPayment: triStateSchema.default('unknown'),
  guestPortal: triStateSchema.default('unknown'),
  mobileApp: triStateSchema.default('unknown'),
  channelManager: triStateSchema.default('unknown'),
  social: z.record(z.string().max(40), z.string().trim().max(400)).default({}),
  seoNotes: text(2000),
  mobileNotes: text(2000),
  bookingFlowNotes: text(2000),
  sourceUrl: url(),
  observedAt: z.coerce.date().optional(),
});

export const competitorTechClaimSchema = z.object({
  competitorId: id,
  claim: z.string().trim().min(1).max(400),
  category: text(80),
  // A technology claim without a source is not evidence, so the source is required here.
  sourceUrl: z.string().trim().url().max(500),
  observedAt: z.coerce.date().optional(),
  confidence: confidenceSchema.default('medium'),
});

export const competitorPricingObservationSchema = z
  .object({
    competitorId: id,
    serviceId: optionalId,
    pricingModel: text(120),
    packageName: text(200),
    amountMin: z.number().min(0).max(100_000_000).nullable().optional(),
    amountMax: z.number().min(0).max(100_000_000).nullable().optional(),
    currency: z.string().trim().length(3).nullable().optional(),
    billingPeriod: z.enum(['one_time', 'monthly', 'yearly', 'per_booking', 'unknown']).nullable().optional(),
    conditions: text(1000),
    rawText: text(1000),
    sourceUrl: url(),
    observedAt: z.coerce.date().optional(),
    verificationStatus: verificationStatusSchema.default('unverified'),
  })
  .refine(
    (value) =>
      value.amountMin === null ||
      value.amountMin === undefined ||
      value.amountMax === null ||
      value.amountMax === undefined ||
      value.amountMin <= value.amountMax,
    { message: 'amountMin must not be greater than amountMax', path: ['amountMin'] },
  );

export const competitorReviewSchema = z.object({
  competitorId: id,
  platform: z.string().trim().min(1).max(80),
  rating: z.number().min(0).max(5).nullable().optional(),
  reviewCount: z.number().int().min(0).max(10_000_000).nullable().optional(),
  reviewDate: z.coerce.date().nullable().optional(),
  reviewUrl: url(),
  positiveThemes: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  negativeThemes: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  painPoints: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  notes: text(2000),
  observedAt: z.coerce.date().optional(),
});

export const evidenceSourceSchema = z.object({
  url: z.string().trim().url().max(500),
  title: text(300),
  sourceType: z
    .enum(['competitor_page', 'product_page', 'news', 'reddit', 'job_post', 'sector_analysis', 'other'])
    .default('other'),
  publisher: text(160),
  fetchedAt: z.coerce.date().nullable().optional(),
  notes: text(2000),
});

export const competitorCompanyLinkSchema = z.object({
  competitorId: id,
  companyId: id,
  relationshipType: z.enum(['same_business', 'partner', 'reseller', 'former_client', 'other']).default('same_business'),
  confidence: confidenceSchema.default('medium'),
  notes: text(1000),
});

export const marketNeedSchema = z.object({
  need: z.string().trim().min(1).max(400),
  requestedBy: text(300),
  evidenceQuote: text(2000),
  sourceId: optionalId,
  coveredBy: text(1000),
  gap: text(2000),
  severity: z.enum(['low', 'medium', 'high']).default('medium'),
  status: z.enum(['open', 'covered', 'dropped']).default('open'),
});

export const marketPainSchema = z.object({
  pain: z.string().trim().min(1).max(400),
  quote: text(2000),
  sourceId: optionalId,
  sourceType: text(120),
  occurrences: z.number().int().min(1).max(1000).default(1),
  costImpact: text(1000),
  ourAnswer: text(2000),
});

export const competitorFindingSchema = z.object({
  kind: z.enum(['gap', 'pain', 'positioning', 'opportunity']).default('gap'),
  title: z.string().trim().min(1).max(300),
  detail: text(4000),
  competitorId: optionalId,
  companyId: optionalId,
  suggestedService: text(200),
  evidenceSourceIds: z.array(id).max(20).default([]),
  confidence: confidenceSchema.default('medium'),
  status: findingStatusSchema.default('new'),
  convertedOpportunityId: optionalId,
  reviewedAt: z.coerce.date().nullable().optional(),
});

/** A finding may only be marked converted together with the opportunity it became. */
export const competitorFindingUpdateSchema = competitorFindingSchema.partial().refine(
  (value) => value.status !== 'converted' || Boolean(value.convertedOpportunityId),
  { message: 'A converted finding needs convertedOpportunityId', path: ['convertedOpportunityId'] },
);

export const competitorCompareSchema = z.object({
  ids: z.array(id).min(2).max(4),
});

export type CompetitorInput = z.infer<typeof competitorSchema>;
export type CompetitorServiceInput = z.infer<typeof competitorServiceSchema>;
export type CompetitorPricingInput = z.infer<typeof competitorPricingObservationSchema>;
export type CompetitorFindingInput = z.infer<typeof competitorFindingSchema>;
