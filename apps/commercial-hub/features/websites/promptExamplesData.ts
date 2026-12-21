import { KIT } from './websitesData';

/**
 * The six worked examples the prompt generator ships with, described from the export rather than restated.
 *
 * Each row resolves the builder, tier, stack and add-ons through the same export the generator reads, and
 * carries the exact command that reproduces that file, so an example is something you can regenerate and
 * compare against instead of a claim. The export gives every example a build_key built from the tool, tier,
 * stack, add-ons, language, prelude, error filter and task hash; that key is what makes two examples the same
 * build or two different ones, so the screen follows the key instead of guessing from the file names.
 */
export interface PromptExampleRow {
  id: string;
  /** The export's build_key: everything that decides what the file contains. */
  buildKey: string;
  file: string;
  builderName: string;
  builderSlug: string;
  tierName: string | null;
  stackName: string | null;
  addonNames: string[];
  lang: string | null;
  task: string | null;
  includesGate: boolean;
  chars: number;
  command: string;
}

const slugOf = (id: string | null | undefined): string | null => (id ? id.slice(id.indexOf(':') + 1) : null);

export function promptExamples(): PromptExampleRow[] {
  const generator = KIT.prompt_generator;
  const examples = generator?.examples ?? [];

  return examples.map((example) => {
    const builder = KIT.builders.find((entry) => entry.id === example.tool_id);
    const tier = KIT.tiers.find((entry) => entry.id === example.tier_id);
    const stack = KIT.stacks.find((entry) => entry.id === example.stack_id);
    const addonNames = (example.addon_ids ?? [])
      .map((id: string) => KIT.addons.find((entry) => entry.id === id))
      .filter(Boolean)
      .map((addon) => addon?.name_ar ?? addon?.name ?? '');

    const parts = ['node generate/prompt.mjs', `--tool ${builder?.slug ?? slugOf(example.tool_id) ?? ''}`];
    if (example.tier_id) parts.push(`--tier ${slugOf(example.tier_id)}`);
    if (example.stack_id) parts.push(`--stack ${slugOf(example.stack_id)}`);
    if ((example.addon_ids ?? []).length) parts.push(`--addons ${(example.addon_ids ?? []).map((id: string) => slugOf(id)).join(',')}`);
    parts.push(`--out ${example.file}`);

    return {
      id: example.id,
      buildKey: example.build_key ?? '',
      file: example.file,
      builderName: builder?.name_ar ?? builder?.name ?? example.tool_id,
      builderSlug: builder?.slug ?? '',
      tierName: tier ? tier.name_ar ?? tier.name ?? null : null,
      stackName: stack ? stack.name_ar ?? stack.name ?? null : null,
      addonNames,
      lang: example.lang ?? null,
      task: example.task ?? null,
      includesGate: Boolean(example.includes_gate),
      chars: Number(example.chars ?? 0),
      command: parts.join(' '),
    };
  });
}
