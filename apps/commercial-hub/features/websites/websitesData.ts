// The import attribute is required: this build is ESM, and a JSON import without it throws
// ERR_IMPORT_ATTRIBUTE_MISSING as the module graph loads. The API must not reach this module
// (see api/_lib/apiModuleGraph.test.ts), but anything else that does should not die on the way in.
import kit from './data/kit.export.json' with { type: 'json' };

/**
 * The delivery kit, read from the export and nothing else.
 *
 * data/kit.export.json is the file the delivery-kit work publishes: stable typed ids, a checksum that
 * changes when the data does, and every sentence in it already written for the reader. Nothing in this
 * module restates its content, so updating the kit is replacing one file.
 *
 * The mapping here is deliberately thin: the export's own field names are the model, and the screens
 * read them directly. Where a field is Arabic prose it is shown as written; where it is an id it is
 * resolved against the export, never duplicated as text.
 */

export interface KitExport {
  schema: string;
  schema_version: string | null;
  checksum: string;
  generated_at: string;
  counts: Record<string, number>;
  tiers: Array<{
    id: string;
    name: string;
    name_ar?: string;
    price: number | null;
    currency?: string;
    price_note_ar?: string;
    build?: boolean;
    stack_id: string | null;
    pages?: { min?: number; max?: number; extra_page_price?: number };
    timeline_days?: number;
    revisions?: number;
    /** The tier's own payment schedule, as percentages of the price. */
    payment_split?: number[];
    design_limits_ar?: string[];
    includes_ar?: string[];
    /** The same bullets in English; a tier the price list has not translated yet has none. */
    includes_en?: string[] | null;
    excludes_ar?: string[];
    addon_ids?: string[];
    market_band?: { low?: number; high?: number; note_ar?: string };
  }>;
  addons: Array<{
    id: string;
    name_ar?: string;
    name?: string;
    price: number | null;
    price_note_ar?: string;
    description_ar?: string;
    /** An add-on carries a band, not one number: the default is what a quote uses. */
    price_low?: number | null;
    price_default?: number | null;
    price_high?: number | null;
    unit?: string;
    applies_to_tier_ids?: string[];
  }>;
  stacks: Array<{
    id: string;
    name: string;
    name_ar?: string;
    why_ar?: string;
    tier_ids?: string[];
    /** The folder tree a build on this stack starts from, one line per path. */
    structure?: string[];
    constraints?: string[];
    forbidden?: string[];
    commands?: Record<string, string>;
  }>;
  disciplines: Array<{
    id: string;
    /** The identifier the export uses for this discipline, and the one the scope lines name. */
    slug?: string;
    name_ar?: string;
    name_en?: string;
    applies_to_stack_ids?: string[];
    scope_in_ar?: string[];
    scope_out_ar?: string[];
    rules_ar?: string[];
    gate_ids?: string[];
    native_error_count?: number;
    skill_md?: string;
  }>;
  gates: Array<{ id: string; name_ar?: string; defects?: Array<{ id: string; order: number; title_ar: string; [key: string]: unknown }> }>;
  builders: Array<{
    id: string;
    name: string;
    name_ar?: string;
    slug?: string;
    vendor?: string;
    kind?: string;
    errors: Array<{
      id: string;
      key?: string;
      discipline_id: string;
      title_ar: string;
      severity?: string;
      evidence?: string;
      symptom_ar?: string;
      cause_ar?: string;
      fix_ar?: string;
      guard?: string;
      source_urls?: string[];
    }>;
  }>;
  error_libraries: {
    by_builder?: unknown;
    by_discipline: Array<{
      id: string;
      discipline_id: string;
      native_count: number;
      builder_count: number;
      total: number;
      errors: Array<{
        id: string;
        key?: string;
        discipline_id: string;
        title_ar: string;
        severity?: string;
        symptom_ar?: string;
        cause_ar?: string;
        fix_ar?: string;
        guard?: string;
        origin?: 'builder' | 'discipline';
        builder_id?: string;
        source_urls?: string[];
      }>;
    }>;
  };
  prompt_generator: {
    id: string;
    command?: string;
    inputs?: Array<{ name: string; required?: boolean; type?: string; values?: string[] }>;
    rules?: string[];
    always_includes?: string[];
    /** The worked examples the generator ships, one file each. */
    examples?: Array<{
      id: string;
      file: string;
      tool_id: string;
      tier_id?: string | null;
      stack_id?: string | null;
      addon_ids?: string[];
      lang?: string;
      prelude?: string;
      error_filter?: string;
      task?: string;
      task_sha?: string;
      build_key?: string;
      generated_at?: string;
      includes_gate?: boolean;
      chars?: number;
    }>;
  };
  client_facing: {
    tax?: { rate_percent?: number; price_basis?: string; vat_line_applies?: boolean; line_ar?: string; decision_ar?: string };
    discounts?: {
      promos?: Array<{ id: string; name_ar: string; percent: number; conditions_ar?: string[]; requires_any_addon?: string[] | null }>;
      max_total_percent?: number;
      tier_floors?: Array<{ tier: string; price: number; why_ar?: string }>;
    };
    pricing?: unknown;
    quote_generator?: unknown;
    proposal?: unknown;
    contract_ids?: string[];
    competitor_ids?: string[];
  };
  contracts: Array<{ id: string; name_ar?: string; title_ar?: string; requires_lawyer_review?: boolean; [key: string]: unknown }>;
  competitors: Array<{ id: string; name_ar?: string; name?: string; [key: string]: unknown }>;
}

export const KIT = kit as unknown as KitExport;

/** The version the app is rendering. Shown quietly so a stale copy is obvious. */
export { addonUnitSuffix, addonPriceRange } from '@aqar/contracts/website-pricing';

export function kitStamp(): { version: string; checksum: string; generatedAt: string } {
  return {
    version: KIT.schema_version ?? 'unversioned',
    checksum: KIT.checksum,
    generatedAt: KIT.generated_at,
  };
}

export function tierName(id: string | null | undefined): string {
  if (!id) return '—';
  const tier = KIT.tiers.find((entry) => entry.id === id);
  return tier?.name_ar ?? tier?.name ?? id;
}

export function stackName(id: string | null | undefined): string {
  if (!id) return '—';
  const stack = KIT.stacks.find((entry) => entry.id === id);
  return stack?.name_ar ?? stack?.name ?? id;
}

export function disciplineName(id: string | null | undefined, locale: 'ar' | 'en' = 'ar'): string {
  if (!id) return '—';
  const discipline = KIT.disciplines.find((entry) => entry.id === id);
  return locale === 'en' ? discipline?.name_en ?? discipline?.name_ar ?? id : discipline?.name_ar ?? discipline?.name_en ?? id;
}

export function builderName(id: string | null | undefined, locale: 'ar' | 'en' = 'ar'): string {
  if (!id) return '—';
  const builder = KIT.builders.find((entry) => entry.id === id);
  return locale === 'en' ? builder?.name ?? builder?.name_ar ?? id : builder?.name_ar ?? builder?.name ?? id;
}

export interface FlatError {
  id: string;
  builderId: string;
  disciplineId: string;
  title_ar: string;
  severity?: string;
  symptom_ar?: string;
  cause_ar?: string;
  fix_ar?: string;
  guard?: string;
  origin: 'builder' | 'discipline';
}

/**
 * The library, read from the file's own index rather than rebuilt here.
 *
 * error_libraries.by_discipline is the export's statement of what each discipline carries: the errors a
 * builder produces, plus the ones that belong to the discipline itself and exist nowhere in a builder.
 * Reading that index is what keeps the rail, the discipline view and the library from disagreeing.
 */
function library(): KitExport['error_libraries']['by_discipline'] {
  return KIT.error_libraries?.by_discipline ?? [];
}

export function allErrors(): FlatError[] {
  const seen = new Set<string>();
  const out: FlatError[] = [];
  for (const entry of library()) {
    for (const error of entry.errors ?? []) {
      if (seen.has(error.id)) continue;
      seen.add(error.id);
      out.push({
        id: error.id,
        // A native error has no builder: it belongs to the discipline, not to a tool.
        builderId: error.builder_id ?? (error.id.startsWith('builder:') ? (error.id.split('/')[0] ?? '') : ''),
        disciplineId: error.discipline_id ?? entry.discipline_id,
        title_ar: error.title_ar,
        severity: error.severity,
        symptom_ar: error.symptom_ar,
        cause_ar: error.cause_ar,
        fix_ar: error.fix_ar,
        guard: error.guard,
        origin: error.origin ?? (error.id.startsWith('builder:') ? 'builder' : 'discipline'),
      });
    }
  }
  return out;
}

/** Every error that belongs to one discipline, and only that discipline. */
export function errorsForDiscipline(disciplineId: string): FlatError[] {
  return allErrors().filter((error) => error.disciplineId === disciplineId);
}

/** The count the export states for a discipline, which is what the rail and the view both show. */
export function errorCountByDiscipline(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of library()) counts[entry.discipline_id] = entry.total;
  return counts;
}

/** The builders that carry an error in this discipline; a discipline-only error has no builder. */
export function buildersForDiscipline(disciplineId: string, locale: 'ar' | 'en' = 'ar'): Array<{ id: string; name: string }> {
  const ids = new Set(
    errorsForDiscipline(disciplineId)
      .map((error) => error.builderId)
      .filter((id) => id.startsWith('builder:')),
  );
  return KIT.builders.filter((builder) => ids.has(builder.id)).map((builder) => ({ id: builder.id, name: locale === 'en' ? builder.name : builder.name_ar ?? builder.name }));
}

/**
 * The prompt, assembled from the export rather than from a template written here: the builder's own
 * guard lines for its known errors, the tier and stack facts, and the discipline's scope boundary.
 */
export function buildPrompt(input: { builderId: string; tierId: string; stackId: string; disciplineId: string; addonIds: string[] }): string {
  const builder = KIT.builders.find((entry) => entry.id === input.builderId);
  const tier = KIT.tiers.find((entry) => entry.id === input.tierId);
  const stack = KIT.stacks.find((entry) => entry.id === input.stackId);
  const discipline = KIT.disciplines.find((entry) => entry.id === input.disciplineId);
  const lines: string[] = [];

  lines.push(`Tool: ${builder?.name ?? input.builderId}.`);
  if (tier) {
    const pages = tier.pages ? `${tier.pages.min ?? '?'}-${tier.pages.max ?? '?'} pages` : '';
    lines.push(`Tier: ${tier.name_ar ?? tier.name}${pages ? ` (${pages})` : ''}${tier.timeline_days ? `, ${tier.timeline_days} days` : ''}.`);
  }
  if (stack) lines.push(`Stack: ${stack.name_ar ?? stack.name}.`);
  if (discipline) {
    lines.push(`Discipline: ${discipline.name_ar ?? discipline.name_en ?? discipline.id}.`);
    if (discipline.scope_out_ar?.length) lines.push(`Out of scope: ${discipline.scope_out_ar.join('; ')}`);
  }
  if (input.addonIds.length) {
    const names = input.addonIds
      .map((id) => KIT.addons.find((addon) => addon.id === id)?.name_ar ?? id)
      .join(', ');
    lines.push(`Add-ons: ${names}.`);
  }

  // The discipline's own errors apply whatever tool is used, so they go into the prompt beside the
  // builder's. The export keeps them apart; the prompt is the one place they belong together.
  const builderErrors = (builder?.errors ?? []).map((error) => ({
    title_ar: error.title_ar,
    guard: error.guard,
    fix_ar: error.fix_ar,
    cause_ar: error.cause_ar,
  }));
  const disciplineOnly = errorsForDiscipline(input.disciplineId).filter((error) => error.origin === 'discipline');
  const known: Array<Pick<FlatError, 'title_ar' | 'guard' | 'fix_ar' | 'cause_ar'>> = [...builderErrors, ...disciplineOnly];
  if (known.length) {
    lines.push('');
    lines.push(`Known failures — do not design anything that hits them:`);
    for (const error of known) {
      lines.push(`- ${error.title_ar}: ${error.guard ?? error.fix_ar ?? error.cause_ar ?? ''}`);
    }
  }

  const always = KIT.prompt_generator.always_includes ?? [];
  if (always.length) {
    lines.push('');
    lines.push('Always:');
    for (const line of always) lines.push(`- ${line}`);
  }
  return lines.join('\n');
}


/**
 * The prompt is Arabic with Latin labels, paths, numbers and guard sentences inside it, so a single
 * direction for the block cannot be right for all of it. The block reads right to left, as the rest of
 * the screen does, and every Latin run inside a line is isolated as its own left-to-right unit. That is
 * what stops a page range reversing to "20-15" and what keeps "Tier:" and a guard sentence reading the
 * way they were written. The isolate characters are invisible and are never copied: the clipboard takes
 * the raw prompt, not these lines.
 */
// A backticked fragment is taken whole, so a guard's `using (true)` never gets split into two runs
// that then order themselves against each other.
const LATIN_RUN = /`[^`]*`|[A-Za-z0-9][A-Za-z0-9 .,;:'"/&+%#@=<>|_\-–—:]*/g;

export function promptLines(prompt: string): string[] {
  return prompt.split('\n').map((line) =>
    line.replace(LATIN_RUN, (run) => {
      const trimmed = run.replace(/\s+$/, '');
      const trailing = run.slice(trimmed.length);
      return `\u2066${trimmed}\u2069${trailing}`;
    }),
  );
}

/** The disciplines in the export, in a stable order, for the rail at the top of the module. */
export function disciplineList(locale: 'ar' | 'en' = 'ar'): Array<{ id: string; name: string }> {
  return KIT.disciplines.map((entry) => ({ id: entry.id, name: locale === 'en' ? entry.name_en ?? entry.name_ar ?? entry.id : entry.name_ar ?? entry.name_en ?? entry.id }));
}

/**
 * An out-of-scope line, with the discipline that owns it when the export names one of them. The export
 * writes these as sentences, so the owner is read from the sentence rather than guessed: no match means
 * no owner, and the line still reads as a boundary instead of a parenthetical.
 */
/**
 * The identifier a discipline is named by inside a scope line: `discipline:backend` -> `backend`.
 *
 * The lines say "(تخصص database)", so the identifier is what they carry. Matching display names instead
 * is how the owner links resolved nothing: the display name is prose a rename can change, and the
 * export's own identifier never appears in it.
 */
function disciplineSlug(entry: { id: string; slug?: string }): string {
  return entry.slug ?? entry.id.replace(/^[a-z-]+:/i, '');
}

/** A slug matched as a whole word, so `frontend` does not match inside `frontend-tools`. */
function namesSlug(line: string, slug: string): boolean {
  if (slug.length < 3) return false;
  const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}_-])${escaped}([^\\p{L}\\p{N}_-]|$)`, 'iu').test(line);
}

export function outOfScopeWithOwners(disciplineId: string, locale: 'ar' | 'en' = 'ar'): Array<{ text: string; ownerId: string | null; ownerName: string | null }> {
  const discipline = KIT.disciplines.find((entry) => entry.id === disciplineId);
  const lines = discipline?.scope_out_ar ?? [];
  return lines.map((line) => {
    const owner = KIT.disciplines.find((entry) => {
      if (entry.id === disciplineId) return false;
      return namesSlug(line, disciplineSlug(entry));
    });
    return { text: line, ownerId: owner?.id ?? null, ownerName: owner ? locale === 'en' ? owner.name_en ?? owner.name_ar ?? owner.id : owner.name_ar ?? owner.name_en ?? owner.id : null };
  });
}

/** Every builder in the export, for the prompt selector: the error filter is a different list. */
export function buildersCatalogue(locale: 'ar' | 'en' = 'ar'): Array<{ id: string; name: string }> {
  return KIT.builders.map((builder) => ({ id: builder.id, name: locale === 'en' ? builder.name : builder.name_ar ?? builder.name }));
}

/** One clean boundary line for the prompt: who owns what is not in this discipline. */
export function boundaryLine(disciplineId: string): string {
  const lines = outOfScopeWithOwners(disciplineId);
  if (!lines.length) return '';
  const owned = lines.map((line) => (line.ownerName ? `${line.text} (${line.ownerName})` : line.text));
  return `Out of scope: ${owned.join('; ')}`;
}
