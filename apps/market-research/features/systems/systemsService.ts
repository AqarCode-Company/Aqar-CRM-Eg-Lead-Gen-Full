import { callApi } from "@aqar/api-client";

/**
 * The market systems map: `market-systems-map` in `api/_lib/marketSystems.ts`. Every count in it is
 * read from the records for the market and place asked for, so nothing here adds or guesses one.
 */
export type SystemCategory =
  | "direct_sales"
  | "messaging"
  | "channels"
  | "operations"
  | "compliance"
  | "visibility"
  | "decisions";
export type SystemStance = "build" | "connect" | "later";
export type UpdateKind = "law" | "technology" | "price" | "demand";

export interface OurService {
  kind: "plan" | "addon";
  id: string;
  nameAr: string;
  nameEn: string;
  priceEgp: number | null;
  unit: string | null;
}

export interface MarketSystem {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  category: SystemCategory;
  summary: string;
  stance: SystemStance;
  service: OurService | null;
  /** Competitors that offer it, of those whose capabilities were recorded; null when nothing matches it. */
  competitors: number | null;
  /** Solution briefs in Solution Studio that build it, archived ones left out (BR-72). */
  solutions?: number;
}

export interface SystemPain {
  id: string;
  systemId: string | null;
  pain: string;
  impact: number | null;
  spread: number | null;
  size: number | null;
  cost: string | null;
  answer: string | null;
  howToSpot: string | null;
  /** Clients whose record shows the pain; null when no record can show it. */
  clients: number | null;
  confirmed: number;
  denied: number;
  /** Spread by the clients asked (1 to 5) once three or more answered; null before that. */
  answeredSpread: number | null;
  /** Impact times the answered spread; null until enough clients answered. */
  answeredSize: number | null;
  /** The Venture Studio idea made from this pain, if one was. */
  ideaId: string | null;
}

export interface SystemNeed {
  id: string;
  systemId: string | null;
  need: string;
  gap: string | null;
}

export interface MarketUpdate {
  id: string;
  systemId: string | null;
  kind: UpdateKind;
  title: string;
  effect: string;
  effectiveOn: string | null;
  deadlineOn: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
}

export interface SystemsMap {
  systems: MarketSystem[];
  pains: SystemPain[];
  needs: SystemNeed[];
  updates: MarketUpdate[];
  clients: number;
  competitorsReviewed: number;
}

export function getSystemsMap(scope: {
  market: string;
  place: string;
}): Promise<SystemsMap> {
  return callApi("market-systems-map", scope);
}

/** Turn a pain into a Venture Studio idea; pressing again returns the same idea. */
export function makePainIdea(
  painId: string,
): Promise<{ ideaId: string; created: boolean }> {
  return callApi("pain-idea", { painId });
}

/** One part of the place in force, as the CRM coverage card counts it (`prospects-coverage`). */
export interface StartPart {
  /** What the header holds to open this part; null for a place only typed as text. */
  place: string | null;
  nameAr: string | null;
  nameEn: string | null;
  total: number;
  contacted: number;
  /** Not spoken to yet, needs a site, and has a phone. */
  ready: number;
  competitors: number | null;
  /** How promising it is beside the other parts, out of 100. */
  score: number;
}

/** The parts of the place in force for the market, those under half contacted first, the most promising at the top. */
export function getWhereToStart(scope: {
  market: string;
  place: string;
}): Promise<{ parts: StartPart[] }> {
  return callApi("prospects-coverage", scope);
}
