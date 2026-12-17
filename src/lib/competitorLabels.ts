/**
 * Display labels for competitor values that are stored as short machine keys.
 *
 * The database keeps the key it was given; only the screen is translated. A value with no
 * locale entry is humanised rather than printed raw, so a camelCase or snake_case token can
 * never reach an Arabic card.
 */

type Translate = (path: string) => string;

const KNOWN: Record<string, Record<string, string>> = {
  capability: {
    bookingEngine: 'competitors.capBookingEngine',
    onlinePayment: 'competitors.capOnlinePayment',
    partialPayment: 'competitors.capPartialPayment',
    guestPortal: 'competitors.capGuestPortal',
    mobileApp: 'competitors.capMobileApp',
    channelManager: 'competitors.capChannelManager',
    loyalty: 'competitors.capLoyalty',
    pms: 'competitors.capPms',
    crm: 'competitors.capCrm',
    api: 'competitors.capApi',
    reporting: 'competitors.capReporting',
    paymentGateway: 'competitors.capPaymentGateway',
    otaIntegration: 'competitors.capOtaIntegration',
    multilingual: 'competitors.capMultilingual',
    whiteLabel: 'competitors.capWhiteLabel',
    whatsappBooking: 'competitors.capWhatsappBooking',
    taxInvoice: 'competitors.capTaxInvoice',
    arabicSupport: 'competitors.capArabicSupport',
    codeOwnership: 'competitors.capCodeOwnership',
  },
  category: {
    pms: 'competitors.catPms',
    booking_engine: 'competitors.catBookingEngine',
    channel_manager: 'competitors.catChannelManager',
    payment_gateway: 'competitors.catPaymentGateway',
    website: 'competitors.catWebsite',
    crm: 'competitors.catCrm',
    marketing: 'competitors.catMarketing',
    agency: 'competitors.catAgency',
    other: 'competitors.catOther',
  },
  delivery: {
    saas: 'competitors.deliverySaas',
    cloud: 'competitors.deliverySaas',
    on_premise: 'competitors.deliveryOnPremise',
    hosted: 'competitors.deliveryHosted',
    service: 'competitors.deliveryService',
    agency: 'competitors.deliveryAgency',
    one_time: 'competitors.deliveryOneTime',
  },
  pricing: {
    subscription: 'competitors.pricingSubscription',
    commission: 'competitors.pricingCommission',
    one_time: 'competitors.pricingOneTime',
    per_room: 'competitors.pricingPerRoom',
    per_booking: 'competitors.pricingPerBooking',
    custom: 'competitors.pricingCustom',
    free: 'competitors.pricingFree',
  },
  billing: {
    monthly: 'competitors.billingMonthly',
    quarterly: 'competitors.billingQuarterly',
    yearly: 'competitors.billingYearly',
    annual: 'competitors.billingYearly',
    one_time: 'competitors.billingOneTime',
    per_booking: 'competitors.billingPerBooking',
  },
  sourceType: {
    competitor_page: 'competitors.sourceCompetitorPage',
    product_page: 'competitors.sourceProductPage',
    pricing_page: 'competitors.sourcePricingPage',
    website: 'competitors.sourceWebsite',
    news: 'competitors.sourceNews',
    reddit: 'competitors.sourceReddit',
    job_post: 'competitors.sourceJobPost',
    sector_analysis: 'competitors.sourceSectorAnalysis',
    review_site: 'competitors.sourceReviewSite',
    social: 'competitors.sourceSocial',
    sales_call: 'competitors.sourceSalesCall',
    document: 'competitors.sourceDocument',
    other: 'competitors.sourceOther',
  },
};

/** Turns `bookingEngine` or `on_premise` into "booking engine" / "on premise". */
export function humanizeKey(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A capability label captured at import wins over any mapping: it is the sheet's own wording. */
export function capabilityLabel(
  key: string,
  captured: string | null | undefined,
  t: Translate,
): string {
  const label = (captured ?? '').trim();
  if (label) return label;
  return competitorLabel('capability', key, t);
}

export function competitorLabel(
  kind: keyof typeof KNOWN,
  raw: string | null | undefined,
  t: Translate,
): string {
  const value = (raw ?? '').trim();
  if (!value) return '—';
  const path = KNOWN[kind]?.[value];
  if (path) {
    const label = t(path);
    if (label && label !== path) return label;
  }
  return humanizeKey(value);
}
