import kit from '../websites/data/kit.export.json';

/**
 * The reference library: the delivery kit, indexed for reading inside the app.
 *
 * The kit export is the single source — the same file the Websites screen reads and the same one
 * the pricing sync verifies against. Nothing here restates it: this module only groups it into
 * sections and turns each entry into a title, a one-line summary and a set of labelled fields, so
 * one screen can show any of them without a per-section component.
 *
 * A field is `{ label, value }` for a single line, or `{ label, items }` for a list. Arabic prose is
 * shown exactly as the kit wrote it; ids are resolved against the export rather than printed.
 */

export type LibraryField = { label: string; value: string } | { label: string; items: string[] };

export interface LibraryEntry {
  id: string;
  title: string;
  subtitle: string;
  /** What the list shows on the right: a price, a count, or nothing. */
  badge?: string;
  /** Everything the viewer shows, in order. */
  fields: LibraryField[];
  /** The kit's own path for this entry, so a reader can find the source. */
  path?: string;
  search: string;
}

export interface LibrarySection {
  id: string;
  titleKey: string;
  entries: LibraryEntry[];
}

type Loose = Record<string, unknown>;

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const asList = (value: unknown): string[] =>
  asArray(value)
    .map((item) => (typeof item === 'string' ? item : ''))
    .filter(Boolean);
const money = (value: unknown, currency = 'EGP'): string => {
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return `${amount.toLocaleString('en-US')} ${currency}`;
};

function idLabel(list: unknown, id: unknown, key: 'name_ar' | 'name' | 'title_ar' = 'name_ar'): string {
  const wanted = asText(id);
  if (!wanted) return '';
  const found = asArray(list)
    .map((item) => (item && typeof item === 'object' ? (item as Loose) : null))
    .find((item) => item && asText(item.id) === wanted);
  if (!found) return wanted;
  return asText(found[key]) || asText(found.name) || asText(found.title_ar) || wanted;
}

const data = kit as unknown as Loose;

const tiers = asArray(data.tiers).map((item) => item as Loose);
const addons = asArray(data.addons).map((item) => item as Loose);
const stacks = asArray(data.stacks).map((item) => item as Loose);
const disciplines = asArray(data.disciplines).map((item) => item as Loose);
const gates = asArray(data.gates).map((item) => item as Loose);
const builders = asArray(data.builders).map((item) => item as Loose);
const contracts = asArray(data.contracts).map((item) => item as Loose);
const competitors = asArray(data.competitors).map((item) => item as Loose);
const docs = asArray(data.docs).map((item) => item as Loose);

function tierEntry(tier: Loose): LibraryEntry {
  const pages = (tier.pages ?? {}) as Loose;
  const fields: LibraryField[] = [];
  const price = money(tier.price, asText(tier.currency) || 'EGP');
  if (price) fields.push({ label: 'السعر', value: price });
  if (asText(tier.price_note_ar)) fields.push({ label: 'ملاحظة السعر', value: asText(tier.price_note_ar) });
  if (typeof tier.timeline_days === 'number') fields.push({ label: 'المدة', value: `${tier.timeline_days} يوم` });
  if (pages.min || pages.max) fields.push({ label: 'الصفحات', value: `${pages.min ?? 0}–${pages.max ?? 0}` });
  if (typeof tier.revisions === 'number') fields.push({ label: 'المراجعات', value: String(tier.revisions) });
  if (asText(tier.stack_id)) fields.push({ label: 'التقنية', value: idLabel(stacks, tier.stack_id, 'name') });
  const includes = asList(tier.includes_ar);
  if (includes.length) fields.push({ label: 'يشمل', items: includes });
  const excludes = asList(tier.excludes_ar);
  if (excludes.length) fields.push({ label: 'لا يشمل', items: excludes });
  const limits = asList(tier.design_limits_ar);
  if (limits.length) fields.push({ label: 'حدود التصميم', items: limits });
  const addonIds = asArray(tier.addon_ids).map((id) => idLabel(addons, id)).filter(Boolean);
  if (addonIds.length) fields.push({ label: 'إضافات مرتبطة', items: addonIds });
  return {
    id: asText(tier.id),
    title: asText(tier.name_ar) || asText(tier.name) || asText(tier.id),
    subtitle: asText(tier.slug) || '',
    badge: price,
    fields,
    path: asText(tier.path) || undefined,
    search: `${asText(tier.name_ar)} ${asText(tier.name)} ${asText(tier.slug)} ${includes.join(' ')}`.toLowerCase(),
  };
}

function addonEntry(addon: Loose): LibraryEntry {
  const low = money(addon.price_low, asText(addon.currency) || 'EGP');
  const high = money(addon.price_high, asText(addon.currency) || 'EGP');
  const fields: LibraryField[] = [];
  const def = money(addon.price_default, asText(addon.currency) || 'EGP');
  if (def) fields.push({ label: 'السعر المعتاد', value: def });
  if (low || high) fields.push({ label: 'النطاق', value: `${low || '—'} — ${high || '—'}` });
  if (asText(addon.trigger_ar)) fields.push({ label: 'متى يُضاف', value: asText(addon.trigger_ar) });
  if (asText(addon.scope_ar)) fields.push({ label: 'النطاق', value: asText(addon.scope_ar) });
  const limits = asList(addon.limits_ar);
  if (limits.length) fields.push({ label: 'حدود', items: limits });
  if (asText(addon.market_note_ar)) fields.push({ label: 'ملاحظة السوق', value: asText(addon.market_note_ar) });
  const tierIds = asArray(addon.applies_to_tier_ids).map((id) => idLabel(tiers, id)).filter(Boolean);
  if (tierIds.length) fields.push({ label: 'ينطبق على', items: tierIds });
  return {
    id: asText(addon.id),
    title: asText(addon.name_ar) || asText(addon.name) || asText(addon.id),
    subtitle: asText(addon.unit) || asText(addon.slug) || '',
    badge: def,
    fields,
    path: asText(addon.path) || undefined,
    search: `${asText(addon.name_ar)} ${asText(addon.name)} ${asText(addon.slug)}`.toLowerCase(),
  };
}

function stackEntry(stack: Loose): LibraryEntry {
  const fields: LibraryField[] = [];
  if (asText(stack.why_ar)) fields.push({ label: 'ليه', value: asText(stack.why_ar) });
  const constraints = asList(stack.constraints);
  if (constraints.length) fields.push({ label: 'قيود', items: constraints });
  const forbidden = asList(stack.forbidden);
  if (forbidden.length) fields.push({ label: 'ممنوع', items: forbidden });
  const commands = (stack.commands ?? {}) as Record<string, unknown>;
  const commandLines = Object.entries(commands)
    .map(([key, value]) => `${key}: ${asText(value)}`)
    .filter((line) => !line.endsWith(': '));
  if (commandLines.length) fields.push({ label: 'أوامر', items: commandLines });
  const tierIds = asArray(stack.tier_ids).map((id) => idLabel(tiers, id)).filter(Boolean);
  if (tierIds.length) fields.push({ label: 'المستويات', items: tierIds });
  return {
    id: asText(stack.id),
    title: asText(stack.name_ar) || asText(stack.name) || asText(stack.id),
    subtitle: asText(stack.slug) || '',
    fields,
    path: asText(stack.path) || undefined,
    search: `${asText(stack.name_ar)} ${asText(stack.name)} ${constraints.join(' ')}`.toLowerCase(),
  };
}

function disciplineEntry(discipline: Loose): LibraryEntry {
  const fields: LibraryField[] = [];
  const inScope = asList(discipline.scope_in_ar);
  if (inScope.length) fields.push({ label: 'داخل النطاق', items: inScope });
  const outScope = asList(discipline.scope_out_ar);
  if (outScope.length) fields.push({ label: 'خارج النطاق', items: outScope });
  const rules = asList(discipline.rules_ar);
  if (rules.length) fields.push({ label: 'قواعد', items: rules });
  if (typeof discipline.native_error_count === 'number') {
    fields.push({ label: 'أخطاء معروفة', value: String(discipline.native_error_count) });
  }
  return {
    id: asText(discipline.id),
    title: asText(discipline.name_ar) || asText(discipline.name_en) || asText(discipline.id),
    subtitle: asText(discipline.name_en) || asText(discipline.slug) || '',
    badge: typeof discipline.native_error_count === 'number' ? String(discipline.native_error_count) : undefined,
    fields,
    path: asText(discipline.skill_md) || asText(discipline.path) || undefined,
    search: `${asText(discipline.name_ar)} ${asText(discipline.name_en)} ${rules.join(' ')}`.toLowerCase(),
  };
}

function gateEntry(gate: Loose): LibraryEntry {
  const defects = asArray(gate.defects).map((item) => item as Loose);
  const fields: LibraryField[] = [];
  if (defects.length) {
    fields.push({
      label: 'العيوب المفحوصة',
      items: defects
        .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
        .map((defect) => `${Number(defect.order ?? 0)}. ${asText(defect.title_ar) || asText(defect.id)}`),
    });
  }
  const files = asList(gate.files);
  if (files.length) fields.push({ label: 'الملفات', items: files });
  return {
    id: asText(gate.id),
    title: asText(gate.name_ar) || asText(gate.id),
    subtitle: asText(gate.slug) || '',
    badge: `${defects.length}`,
    fields,
    path: asText(gate.path) || undefined,
    search: `${asText(gate.name_ar)} ${defects.map((d) => asText(d.title_ar)).join(' ')}`.toLowerCase(),
  };
}

function builderEntry(builder: Loose): LibraryEntry {
  const errors = asArray(builder.errors).map((item) => item as Loose);
  const fields: LibraryField[] = [];
  if (asText(builder.vendor)) fields.push({ label: 'المزوّد', value: asText(builder.vendor) });
  if (asText(builder.kind)) fields.push({ label: 'النوع', value: asText(builder.kind) });
  const surfaces = asList(builder.surfaces);
  if (surfaces.length) fields.push({ label: 'الأسطح', items: surfaces });
  if (errors.length) {
    fields.push({
      label: 'أخطاء معروفة',
      items: errors.slice(0, 40).map((error) => {
        const parts = [asText(error.title_ar) || asText(error.id)];
        if (asText(error.symptom_ar)) parts.push(`الأعراض: ${asText(error.symptom_ar)}`);
        if (asText(error.fix_ar)) parts.push(`الحل: ${asText(error.fix_ar)}`);
        return parts.join(' — ');
      }),
    });
  }
  return {
    id: asText(builder.id),
    title: asText(builder.name_ar) || asText(builder.name) || asText(builder.id),
    subtitle: asText(builder.name) || '',
    badge: `${errors.length}`,
    fields,
    search: `${asText(builder.name_ar)} ${asText(builder.name)} ${errors.map((e) => asText(e.title_ar)).join(' ')}`.toLowerCase(),
  };
}

function contractEntry(contract: Loose): LibraryEntry {
  const fields: LibraryField[] = [];
  if (contract.requires_lawyer_review === true) {
    fields.push({ label: 'المراجعة', value: 'محتاج مراجعة محامي قبل الاستخدام' });
  }
  if (asText(contract.slug)) fields.push({ label: 'المعرّف', value: asText(contract.slug) });
  return {
    id: asText(contract.id),
    title: asText(contract.title_ar) || asText(contract.slug) || asText(contract.id),
    subtitle: asText(contract.slug) || '',
    fields,
    path: asText(contract.path) || undefined,
    search: `${asText(contract.title_ar)} ${asText(contract.slug)}`.toLowerCase(),
  };
}

function competitorEntry(competitor: Loose): LibraryEntry {
  const fields: LibraryField[] = [];
  if (asText(competitor.site)) fields.push({ label: 'الموقع', value: asText(competitor.site) });
  if (asText(competitor.threat)) fields.push({ label: 'درجة التهديد', value: asText(competitor.threat) });
  if (asText(competitor.positioning_ar)) fields.push({ label: 'التمركز', value: asText(competitor.positioning_ar) });
  const prices = asArray(competitor.published_prices)
    .map((item) => (item && typeof item === 'object' ? (item as Loose) : null))
    .filter(Boolean)
    .map((item) => {
      const label = asText(item!.label) || asText(item!.name) || '';
      const amount = money(item!.price, asText(item!.currency) || 'EGP');
      return [label, amount].filter(Boolean).join(': ');
    })
    .filter(Boolean);
  if (prices.length) fields.push({ label: 'أسعار منشورة', items: prices });
  return {
    id: asText(competitor.id),
    title: asText(competitor.name) || asText(competitor.slug) || asText(competitor.id),
    subtitle: asText(competitor.slug) || '',
    fields,
    path: asText(competitor.path) || undefined,
    search: `${asText(competitor.name)} ${asText(competitor.slug)} ${asText(competitor.positioning_ar)}`.toLowerCase(),
  };
}

function docEntry(doc: Loose): LibraryEntry {
  const fields: LibraryField[] = [];
  if (asText(doc.audience)) fields.push({ label: 'لمين', value: asText(doc.audience) });
  return {
    id: asText(doc.id),
    title: asText(doc.title_ar) || asText(doc.id),
    subtitle: asText(doc.audience) || '',
    fields,
    path: asText(doc.path) || undefined,
    search: `${asText(doc.title_ar)} ${asText(doc.audience)}`.toLowerCase(),
  };
}

export const LIBRARY_SECTIONS: LibrarySection[] = [
  { id: 'tiers', titleKey: 'library.section.tiers', entries: tiers.map(tierEntry) },
  { id: 'addons', titleKey: 'library.section.addons', entries: addons.map(addonEntry) },
  { id: 'stacks', titleKey: 'library.section.stacks', entries: stacks.map(stackEntry) },
  { id: 'disciplines', titleKey: 'library.section.disciplines', entries: disciplines.map(disciplineEntry) },
  { id: 'gates', titleKey: 'library.section.gates', entries: gates.map(gateEntry) },
  { id: 'builders', titleKey: 'library.section.builders', entries: builders.map(builderEntry) },
  { id: 'contracts', titleKey: 'library.section.contracts', entries: contracts.map(contractEntry) },
  { id: 'competitors', titleKey: 'library.section.competitors', entries: competitors.map(competitorEntry) },
  { id: 'docs', titleKey: 'library.section.docs', entries: docs.map(docEntry) },
];

/** The kit's own metadata, shown at the top of the screen so a reader knows which version they hold. */
export const LIBRARY_META = {
  checksum: asText(data.checksum),
  generatedAt: asText(data.generated_at),
  schemaVersion: asText(data.schema_version),
  totalEntries: LIBRARY_SECTIONS.reduce((sum, section) => sum + section.entries.length, 0),
};
