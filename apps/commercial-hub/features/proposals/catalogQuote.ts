import type { NativeCommercialEntry } from '@aqar/contracts/commercial-catalog';
import type { Discount, Quote } from '../websites/pricing';

const round = (value: number) => Math.round(value * 100) / 100;

export function buildCatalogQuote(entries: readonly NativeCommercialEntry[], language: 'ar' | 'en', discount: Discount | null): Quote {
  if (!entries.length || new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error('Invalid catalog selection');
  const lines: Quote['lines'] = entries.map((entry, index) => ({ id: `catalog:${entry.id}`,
    label: language === 'ar' ? entry.nameAr : entry.nameEn, amount: entry.priceEgp,
    unit: entry.unit, kind: index === 0 ? 'tier' : 'catalog' }));
  const sum = (unit: string) => round(lines.filter(line => line.unit === unit).reduce((n, line) => n + line.amount, 0));
  const subtotal = sum('per_project');
  if (discount && (!discount.reason.trim() || !discount.actor.trim() || !Number.isFinite(discount.value)
    || discount.value <= 0 || (discount.kind === 'percent' && discount.value > 100)
    || (discount.kind === 'amount' && discount.value > subtotal))) throw new Error('Invalid discount');
  const applied = discount ? { ...discount, amount: round(discount.kind === 'percent' ? subtotal * discount.value / 100 : discount.value) } : null;
  return { currency: 'EGP', lines, subtotal, discount: applied, total: round(subtotal - (applied?.amount ?? 0)),
    monthlyTotal: sum('per_month') || undefined, yearlyTotal: sum('per_year') || undefined, validityDays: 14, notes: [] };
}
