/** Company identity, sector and website remain on the company record. */
export const BUSINESS_MODELS = ['unspecified', 'b2b', 'b2c', 'b2b2c', 'marketplace', 'other'] as const;
export const BUSINESS_SIZES = ['unspecified', 'solo', 'small', 'medium', 'large'] as const;
export type BusinessModel = (typeof BUSINESS_MODELS)[number];
export type BusinessSize = (typeof BUSINESS_SIZES)[number];
export type RequirementLink = { requirement: string; systemId: string };
export type BusinessSystem = {
  id: string;
  nameAr: string;
  nameEn: string;
  stance: 'build' | 'connect' | 'later';
  service: { kind: 'plan' | 'addon'; id: string; nameAr: string; nameEn: string; priceEgp: number | null } | null;
};
export type BusinessCoverage = { requirements: string[]; links: RequirementLink[]; systems: BusinessSystem[] };

export const HOSPITALITY_PROPERTY_TYPES = [
  'guest_house', 'hostel', 'boutique_hotel', 'independent_hotel', 'business_hotel',
  'beach_hotel', 'eco_lodge', 'serviced_apartments', 'resort', 'luxury_resort',
  'hotel_chain', 'management_group', 'other',
] as const;
export type HospitalityPropertyType = (typeof HOSPITALITY_PROPERTY_TYPES)[number];
export interface HospitalityDiscovery {
  propertyType: HospitalityPropertyType | '';
  rooms: number | null;
  properties: number | null;
  outlets: number | null;
  employees: number | null;
  operatingModel: string;
  seasonality: string;
  currentSystems: string;
  operationalProblems: string;
  decisionMaker: string;
  constraints: string;
}
export const EMPTY_HOSPITALITY_DISCOVERY: HospitalityDiscovery = {
  propertyType: '', rooms: null, properties: null, outlets: null, employees: null,
  operatingModel: '', seasonality: '', currentSystems: '', operationalProblems: '',
  decisionMaker: '', constraints: '',
};

export interface BusinessProfile {
  version: number;
  model: BusinessModel;
  size: BusinessSize;
  category: string;
  audience: string;
  geographicMarkets: string[];
  primaryLanguage: string;
  additionalLanguages: string[];
  goals: string[];
  digitalPresence: string;
  integrations: string[];
  expectedUsage: string;
  functionality: string[];
  /** Explicitly reviewed links from discovery text to the market's systems. */
  requirementLinks?: RequirementLink[];
  /** Optional observations about the company, independent of confirmed requirements. */
  hospitalityDiscovery?: HospitalityDiscovery | null;
  growth: string;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  timeline: string;
  specialRequirements: string;
}

export const EMPTY_BUSINESS_PROFILE: BusinessProfile = {
  version: 0, model: 'unspecified', size: 'unspecified', category: '', audience: '',
  geographicMarkets: [], primaryLanguage: '', additionalLanguages: [], goals: [],
  digitalPresence: '', integrations: [], expectedUsage: '', functionality: [], requirementLinks: [], growth: '',
  budgetMin: null, budgetMax: null, currency: '', timeline: '', specialRequirements: '',
};

/** Editable discovery prompts, not claims about a client or automatic plan selections. */
export const INDUSTRY_TEMPLATES = {
  hotel: ['Room types', 'Availability', 'Direct booking', 'Guest contact'],
  hostel: ['Bed availability', 'Room types', 'Direct booking', 'Guest contact'],
  realEstate: ['Property listings', 'Search and filters', 'Enquiry forms'],
  travel: ['Tour listings', 'Availability', 'Booking enquiries'],
  restaurant: ['Menu', 'Table reservations', 'Location and hours'],
  ecommerce: ['Product catalogue', 'Cart', 'Checkout'],
  corporate: ['Company profile', 'Services', 'Contact forms'],
  professional: ['Services', 'Case studies', 'Consultation booking'],
  education: ['Courses', 'Admissions enquiries', 'Schedules'],
  healthcare: ['Services', 'Practitioner profiles', 'Appointment enquiries'],
  startup: ['Product overview', 'Lead capture', 'Analytics'],
  custom: [],
} as const;
export type IndustryTemplate = keyof typeof INDUSTRY_TEMPLATES;
