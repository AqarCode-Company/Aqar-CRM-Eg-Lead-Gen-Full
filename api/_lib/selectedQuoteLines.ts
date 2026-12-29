import type { QuoteSnapshot } from './commercialQuote.js';
import { websitePlanIds } from '../../packages/contracts/src/website-pricing.js';

/** The selected catalogue records and the priced lines must describe the same deal. */
export function selectedQuoteLinesMatch(
  quote: QuoteSnapshot, tierId: string, addonIds: readonly string[], addonUnits: ReadonlyMap<string, string>,
): boolean {
  const plan = websitePlanIds.find(id => id === tierId);
  if (!plan) return false;
  const tier = quote.lines.find(line => line.kind === 'tier');
  const tierKey = tier?.id.replace(/^tier:/, '').replace(/^t[0-3]-/, '');
  if (tierKey !== plan || (tier?.unit && tier.unit !== 'per_project')) return false;
  const canonical = (id: string) => id.startsWith('addon:') ? id : `addon:${id}`;
  const selected = addonIds.map(canonical);
  const lines = quote.lines.filter(line => line.kind === 'addon');
  if (new Set(selected).size !== selected.length || lines.length !== selected.length) return false;
  const priced = new Set(lines.map(line => canonical(line.id)));
  if (priced.size !== selected.length || selected.some(id => !priced.has(id))) return false;
  return lines.every(line => addonUnits.has(canonical(line.id)) &&
    line.unit === addonUnits.get(canonical(line.id)));
}
