import { callApi } from '@aqar/api-client';

/**
 * Market prices: `market-pricing-map` in `api/_lib/marketPricing.ts`. Prices are compared only within
 * one unit and one currency, and every figure here is worked out by the API from the records.
 */
export type PriceUnit = 'one_time' | 'monthly' | 'yearly' | 'per_booking' | 'percent_of_booking' | 'free' | 'on_request' | 'unknown';

export interface UnitStats {
  unit: PriceUnit;
  count: number;
  min: number;
  median: number;
  max: number;
}

export interface CompetitorPrice {
  id: string;
  competitorId: string;
  competitor: string;
  packageName: string | null;
  unit: PriceUnit | null;
  min: number | null;
  max: number | null;
  currency: string | null;
  regular: number | null;
  conditions: string | null;
  sourceUrl: string | null;
  observedOn: string;
  status: string;
}

export interface PricedSystem {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  stance: 'build' | 'connect' | 'later';
  service: { id: string; nameAr: string; nameEn: string; priceEgp: number; unit: PriceUnit } | null;
  units: UnitStats[];
  foreign: { unit: PriceUnit; currency: string; amount: number; competitor: string }[];
  position: 'lowest' | 'middle' | 'highest' | null;
  competitorsPriced: number;
  competitorsOnRequest: number;
  competitorsFree: number;
  offers: { competitor: string; packageName: string | null; amount: number | null; regular: number; currency: string | null; unit: PriceUnit | null; endsOn: string | null; ended: boolean }[];
  prices: CompetitorPrice[];
}

export interface PricePackage {
  id: string;
  sectorId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  summaryAr: string;
  planId: string | null;
  addonIds: string[];
  priceEgp: number;
  floorEgp: number;
  deliveryDays: number;
  isActive: boolean;
  partsEgp: number | null;
  partsFloorEgp: number | null;
  savingEgp: number | null;
}

export interface PricePromotion {
  id: string;
  sectorId: string | null;
  packageId: string | null;
  code: string;
  nameAr: string;
  kind: 'percent' | 'amount';
  value: number;
  startsOn: string;
  endsOn: string;
  maxUses: number | null;
  uses: number;
  conditionsAr: string[];
  state: 'running' | 'upcoming' | 'ended' | 'stopped';
}

export interface MarketPricing {
  systems: PricedSystem[];
  unassignedPrices: number;
  packages: PricePackage[];
  promotions: PricePromotion[];
  maxOfferPercent: number;
}

export const getMarketPricing = (scope: { market?: string }) => callApi<MarketPricing>('market-pricing-map', scope);
