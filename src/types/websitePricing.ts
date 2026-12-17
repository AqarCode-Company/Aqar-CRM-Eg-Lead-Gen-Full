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

export type WebsiteAddonFields = {
  nameEn: string;
  nameAr: string;
  priceEgp: number | null;
  includesEn: string[];
  includesAr: string[];
};
export type WebsiteAddon = WebsiteAddonFields & {
  id: string;
  unit: string;
  unitSuffixEn: string;
  unitSuffixAr: string;
};
export type EditableWebsiteAddon = WebsiteAddon & { version: number; floorEgp: number | null; highEgp: number | null };
export type WebsiteAddonChange = Omit<WebsitePricingChange, 'before' | 'after'> & {
  before: WebsiteAddonFields;
  after: WebsiteAddonFields;
};
