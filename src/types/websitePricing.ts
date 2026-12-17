export const websitePlanIds = ['design', 'start', 'dashboard', 'store'] as const;
export type WebsitePlanId = (typeof websitePlanIds)[number];

export type WebsitePlanFields = {
  nameEn: string;
  nameAr: string;
  priceEgp: number;
  deliveryDays: number;
  includesEn: string[];
  includesAr: string[];
};

export type WebsitePlan = WebsitePlanFields & { id: WebsitePlanId };
export type EditableWebsitePlan = WebsitePlan & { version: number };
export type WebsitePricingChange = {
  version: number;
  actorUid: string;
  actorEmail: string | null;
  changedAt: string;
  before: WebsitePlanFields;
  after: WebsitePlanFields;
};
