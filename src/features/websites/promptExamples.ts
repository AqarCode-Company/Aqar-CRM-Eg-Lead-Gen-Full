import { KIT } from './websitesData';

/**
 * The six worked examples the prompt generator ships with, described from the export rather than restated.
 *
 * Each row resolves the builder, tier, stack and add-ons through the same export the generator reads, and
 * carries the exact command that reproduces that file, so an example is something you can regenerate and
 * compare against instead of a claim.
 */
export interface PromptExampleRow {
  id: string;
  /** The output files this row stands for. More than one means the export carries the same build twice. */
  files: string[];
  file: string;
  builderName: string;
  builderSlug: string;
  tierName: string | null;
  stackName: string | null;
  addonNames: string[];
  includesGate: boolean;
  chars: number;
  command: string;
}

const slugOf = (id: string | null | undefined): string | null => (id ? id.slice(id.indexOf(':') + 1) : null);

export function promptExamples(): PromptExampleRow[] {
  const generator = KIT.prompt_generator;
  const examples = generator?.examples ?? [];
  const rows: PromptExampleRow[] = [];
  // Two entries that describe the same builder, tier, stack, add-ons and size are the same build under two
  // file names. They collapse into one card that names both files, so the screen never shows a duplicate
  // card and never hides one either; the defect stays visible until the export is fixed.
  const seen = new Map<string, PromptExampleRow>();

  for (const example of examples) {
    const builder = KIT.builders.find((entry) => entry.id === example.tool_id);
    const tier = KIT.tiers.find((entry) => entry.id === example.tier_id);
    const stack = KIT.stacks.find((entry) => entry.id === example.stack_id);
    const addons = (example.addon_ids ?? [])
      .map((id: string) => KIT.addons.find((entry) => entry.id === id))
      .filter(Boolean)
      .map((addon) => addon?.name_ar ?? addon?.name ?? '');

    const parts = ['node generate/prompt.mjs', `--tool ${builder?.slug ?? slugOf(example.tool_id) ?? ''}`];
    if (example.tier_id) parts.push(`--tier ${slugOf(example.tier_id)}`);
    if (example.stack_id) parts.push(`--stack ${slugOf(example.stack_id)}`);
    if ((example.addon_ids ?? []).length) parts.push(`--addons ${(example.addon_ids ?? []).map((id: string) => slugOf(id)).join(',')}`);
    parts.push(`--out ${example.file}`);

    const key = [example.tool_id, example.tier_id ?? '', example.stack_id ?? '', (example.addon_ids ?? []).join(','), example.chars ?? 0].join('|');
    const duplicate = seen.get(key);
    if (duplicate) {
      duplicate.files.push(example.file);
      continue;
    }

    const row: PromptExampleRow = {
      id: example.id,
      files: [example.file],
      file: example.file,
      builderName: builder?.name_ar ?? builder?.name ?? example.tool_id,
      builderSlug: builder?.slug ?? '',
      tierName: tier ? tier.name_ar ?? tier.name ?? null : null,
      stackName: stack ? stack.name_ar ?? stack.name ?? null : null,
      addonNames: addons,
      includesGate: Boolean(example.includes_gate),
      chars: Number(example.chars ?? 0),
      command: parts.join(' '),
    };
    seen.set(key, row);
    rows.push(row);
  }
  return rows;
}
