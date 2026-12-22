import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  SegmentedControl,
  Select,
  StatusText,
} from '@aqar/ui/primitives';
import { Checkbox } from '@aqar/ui/choice';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { PromptExamples } from './PromptExamples';
import { QuoteBuilder } from './QuoteBuilder';
import { PageHeader } from '@aqar/ui/layout';
import {
  KIT,
  boundaryLine,
  buildersCatalogue,
  buildersForDiscipline,
  buildPrompt,
  builderName,
  disciplineList,
  disciplineName,
  errorCountByDiscipline,
  errorsForDiscipline,
  kitStamp,
  outOfScopeWithOwners,
  promptLines,
  stackName,
} from './websitesData';

/**
 * The Websites module, organised the way the work is: by discipline first.
 *
 * The rail at the top is the five disciplines, always visible. What follows is only ever about the one
 * that is selected: its skill, what it owns, what it hands over, its own errors and its own prompt.
 * Nothing from another discipline appears on that view, and the out-of-scope lines name the discipline
 * that owns each one instead of sitting in a paragraph as a parenthetical.
 *
 * The kit-wide screens (tiers, stacks, the gate, the client material) are a second, smaller row, because
 * a price list does not belong to frontend or backend and pretending it does would be a lie.
 *
 * Everything is read from data/kit.export.json, and the shell matches the rest of the app: the same
 * page header, the same segmented control, the same card anatomy and the same spacing scale.
 */

const DISCIPLINE_SECTIONS = ['overview', 'errors', 'prompt'] as const;
const KIT_SECTIONS = ['quote', 'tiers', 'stacks', 'gates', 'client'] as const;
type Section = (typeof DISCIPLINE_SECTIONS)[number] | (typeof KIT_SECTIONS)[number];

export function WebsitesView() {
  const { locale, t } = useI18n();
  const stamp = kitStamp();
  const disciplines = useMemo(() => disciplineList(locale), [locale]);
  const counts = useMemo(() => errorCountByDiscipline(), []);
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id ?? '');
  const [section, setSection] = useState<Section>('overview');
  // Two selections, not one. The error filter asks "which tool's errors"; the prompt asks "which tool am
  // I writing this for". Sharing the state meant picking a tool in the prompt silently filtered the errors
  // by a tool the filter does not offer.
  const [builderId, setBuilderId] = useState('');
  const [promptBuilderId, setPromptBuilderId] = useState('');
  // The prompt is built from what was chosen, not from the first row of the export. The defaults are
  // only where the screen starts; every one of them is a control the user can move.
  const [tierId, setTierId] = useState(KIT.tiers[0]?.id ?? '');
  const [stackId, setStackId] = useState(KIT.tiers[0]?.stack_id ?? KIT.stacks[0]?.id ?? '');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const discipline = KIT.disciplines.find((entry) => entry.id === disciplineId);
  const disciplineErrors = errorsForDiscipline(disciplineId);
  // Two lists, for two jobs. The error filter shows the builders that carry an error in this discipline;
  // the prompt selector shows every builder the export supports, because a prompt is a thing you write for
  // a tool, not a thing you filter errors with.
  const builders = buildersForDiscipline(disciplineId, locale);
  const promptBuilders = buildersCatalogue(locale);
  const scopedErrors = disciplineErrors.filter((error) => {
    // A discipline-level error applies whatever tool is used, so the builder filter never hides it.
    if (builderId && error.origin === 'builder' && error.builderId !== builderId) return false;
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [error.title_ar, error.symptom_ar, error.cause_ar, error.fix_ar].join(' ').toLowerCase().includes(needle);
  });

  const tier = KIT.tiers.find((entry) => entry.id === tierId);
  // A tier that does not build (a design-only tier) has no stack, and the prompt must not invent one.
  const stackAllowed = Boolean(tier?.stack_id !== null && tier !== undefined);
  const promptStackId = stackAllowed ? stackId : '';
  const prompt = buildPrompt({
    builderId: promptBuilderId || promptBuilders[0]?.id || '',
    tierId,
    stackId: promptStackId,
    disciplineId,
    addonIds,
  });

  // Only the add-ons the export says apply to this tier are offered, the same rule the quote uses.
  const promptAddons = KIT.addons.filter((addon) => {
    const allowed = addon.applies_to_tier_ids;
    return !allowed?.length || allowed.includes(tierId);
  });

  // A discipline that does not run on the chosen stack is a real mismatch, not a preference: say it
  // beside the prompt instead of letting the generated text imply the pair is fine.
  const disciplineStack = KIT.disciplines.find((entry) => entry.id === disciplineId)?.applies_to_stack_ids;
  const stackMismatch = Boolean(promptStackId && disciplineStack?.length && !disciplineStack.includes(promptStackId));

  const selectTier = (next: string) => {
    setTierId(next);
    setAddonIds([]);
    const nextStack = KIT.tiers.find((entry) => entry.id === next)?.stack_id;
    setStackId(nextStack ?? '');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const sectionOptions: Array<{ value: Section; label: string }> = [
    ...DISCIPLINE_SECTIONS.map((value) => ({ value, label: t(`websites.section.${value}`) })),
    ...KIT_SECTIONS.map((value) => ({ value, label: t(`websites.section.${value}`) })),
  ];

  return (
    <div className="section-stack">
      <PageHeader title={t('websites.title')} description={t('websites.subtitle')}>
        <p className="text-2xs text-[var(--muted-foreground)]" dir="ltr">
          kit {stamp.version} · {stamp.checksum.slice(0, 12)}
        </p>
      </PageHeader>

      <SegmentedControl<string>
        value={disciplineId}
        onChange={(next) => {
          setDisciplineId(next);
          setBuilderId('');
          setSearch('');
        }}
        options={disciplines.map((entry) => ({
          value: entry.id,
          label: `${entry.name} (${counts[entry.id] ?? 0})`,
        }))}
      />

      <SegmentedControl<Section> value={section} onChange={setSection} options={sectionOptions} />

      {section === 'overview' && discipline && (
        <div className="section-stack">
          <Card className="crm-panel">
            <CardHeader>
              <CardTitle>{locale === 'en' ? discipline.name_en ?? discipline.name_ar ?? discipline.id : discipline.name_ar ?? discipline.name_en ?? discipline.id}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              {discipline.skill_md && (
                <div className="text-xs text-[var(--muted-foreground)]" dir="ltr">
                  {discipline.skill_md}
                </div>
              )}
              {discipline.scope_in_ar && (
                <div>
                  <div className="text-xs font-semibold text-[var(--foreground)]">{t('websites.scopeIn')}</div>
                  <ul className="mt-[var(--space-1)] list-inside list-disc text-sm leading-relaxed text-[var(--foreground)]">
                    {discipline.scope_in_ar.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('websites.scopeOut')}</div>
                <ul className="mt-[var(--space-1)] list-inside list-disc text-sm leading-relaxed text-[var(--muted-foreground)]">
                  {outOfScopeWithOwners(disciplineId, locale).map((line) => (
                    <li key={line.text}>
                      {line.text}
                      {line.ownerName && (
                        <button
                          type="button"
                          className="ms-[var(--space-2)] rounded-[var(--radius)] text-[var(--accent-text)] underline focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
                          onClick={() => {
                            if (!line.ownerId) return;
                            setDisciplineId(line.ownerId);
                            // Both error filters name something from the discipline that was on screen.
                            // Carried into the owner's discipline they filter every error out, and the
                            // search box is the worse of the two because nothing on screen shows it.
                            setBuilderId('');
                            setSearch('');
                            setSection('overview');
                          }}
                        >
                          {t('websites.ownedBy')} {line.ownerName}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              {discipline.rules_ar && discipline.rules_ar.length > 0 && (
                <details className="text-sm text-[var(--muted-foreground)]">
                  <summary className="cursor-pointer">{t('websites.rules')}</summary>
                  <ul className="mt-[var(--space-2)] list-inside list-disc leading-relaxed">
                    {discipline.rules_ar.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                <span>
                  {disciplineErrors.length} {t('websites.knownErrors')}
                </span>
                {discipline.gate_ids && discipline.gate_ids.length > 0 && (
                  <span>
                    {t('websites.gates')}: {discipline.gate_ids.map((id) => KIT.gates.find((gate) => gate.id === id)?.name_ar ?? id).join('، ')}
                  </span>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {section === 'errors' && (
        <div className="section-stack">
          <Card className="crm-panel">
            <CardContent className="card-rows">
              <div className="crm-grid-2">
                <FormField label={t('websites.prompt.builder')}>
                  <Select value={builderId} onValueChange={setBuilderId}>
                    <option value="">{t('websites.allBuilders')}</option>
                    {builders.map((builder) => (
                      <option key={builder.id} value={builder.id}>
                        {builder.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('websites.search')}>
                  <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('websites.searchHint')} />
                </FormField>
              </div>
              <div className="text-xs text-[var(--muted-foreground)]">
                {scopedErrors.length} / {counts[disciplineId] ?? disciplineErrors.length} {t('websites.results')} ·{' '}
                {disciplineName(disciplineId)}
              </div>
            </CardContent>
          </Card>
          {scopedErrors.map((error) => (
            <Card key={error.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{error.title_ar}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                  <span>{error.origin === 'discipline' ? t('websites.disciplineOnly') : builderName(error.builderId)}</span>
                  {error.severity && <span>{error.severity}</span>}
                </div>
                {error.symptom_ar && <p className="text-sm leading-relaxed text-[var(--foreground)]">{error.symptom_ar}</p>}
                {error.cause_ar && <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{error.cause_ar}</p>}
                {error.fix_ar && <p className="text-sm leading-relaxed text-[var(--foreground)]">{error.fix_ar}</p>}
                {error.guard && (
                  <p dir="ltr" className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-2)] text-start text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {error.guard}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
          {scopedErrors.length === 0 && (
            <Card className="crm-panel">
              <CardContent className="p-[var(--space-4)] text-sm text-[var(--muted-foreground)]">{t('websites.noResults')}</CardContent>
            </Card>
          )}
        </div>
      )}

      {section === 'prompt' && (
        <Card className="crm-panel">
          <CardHeader>
            <CardTitle>
              {t('websites.prompt.title')} · {disciplineName(disciplineId)}
            </CardTitle>
          </CardHeader>
          <CardContent className="card-rows">
            <div className="crm-grid-2">
              <FormField label={t('websites.prompt.tier')}>
                <Select value={tierId} onValueChange={selectTier}>
                  {KIT.tiers.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name_ar ?? entry.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('websites.prompt.stack')}>
                <Select value={promptStackId} onValueChange={setStackId} disabled={!stackAllowed}>
                  {!stackAllowed && <option value="">{t('websites.prompt.noStack')}</option>}
                  {KIT.stacks.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name_ar ?? entry.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('websites.prompt.builder')}>
                <Select value={promptBuilderId} onValueChange={setPromptBuilderId}>
                  {promptBuilders.map((builder) => (
                    <option key={builder.id} value={builder.id}>
                      {builder.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            {stackMismatch && (
              <StatusText tone="warning" wrap>
                {t('websites.prompt.stackMismatch')}
              </StatusText>
            )}
            {promptAddons.length > 0 && (
              <div className="crm-stack">
                <div className="text-xs font-medium text-[var(--muted-foreground)]">{t('websites.prompt.addonsLabel')}</div>
                <div className="crm-grid-2">
                  {promptAddons.map((addon) => (
                    <Checkbox
                      key={addon.id}
                      checked={addonIds.includes(addon.id)}
                      onChange={(event) =>
                        setAddonIds((prev) =>
                          event.target.checked ? [...prev, addon.id] : prev.filter((id) => id !== addon.id),
                        )
                      }
                      label={addon.name_ar ?? addon.name ?? addon.id}
                      hint={
                        addon.price_default != null || addon.price != null
                          ? `${formatNumber((addon.price_default ?? addon.price) as number)} ${t('websites.egp')}`
                          : t('websites.priceOnRequest')
                      }
                    />
                  ))}
                </div>
              </div>
            )}
            {boundaryLine(disciplineId) && (
              <p dir="auto" className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                {boundaryLine(disciplineId)}
              </p>
            )}
            {/* The prompt is Arabic with Latin labels and Latin guards in it. One direction for the whole
                block cannot be right for both: an LTR block reorders the Arabic parentheses, and an RTL block
                turns the Latin lines around. Each line takes its own direction from its own first strong
                character, so a line that starts with `Tier:` reads left to right and a line that starts in
                Arabic reads right to left, with no range or bracket moving. */}
            <div
              dir="rtl"
              className="max-h-[var(--code-max-block)] overflow-y-auto whitespace-pre-wrap rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] text-start text-sm leading-relaxed"
            >
              {promptLines(prompt).map((line, index) =>
                line.startsWith('- ') ? (
                  // A bullet is a list item, not a hyphen inside a right-to-left line: the marker belongs
                  // on the right where the line starts, and the sentence after it runs the same way.
                  <div key={index} className="flex gap-[var(--space-2)]">
                    <span aria-hidden="true">•</span>
                    <span>{line.slice(2)}</span>
                  </div>
                ) : (
                  <div key={index}>{line || '\u00a0'}</div>
                ),
              )}
            </div>
            <div className="flex items-center gap-[var(--space-2)]">
              <Button size="sm" onClick={() => void copy()}>
                {t('websites.prompt.copy')}
              </Button>
              {copied && <StatusText tone="success">{t('websites.prompt.copied')}</StatusText>}
            </div>
          </CardContent>
        </Card>
      )}

      {section === 'prompt' && <PromptExamples />}

      {section === 'quote' && <QuoteBuilder />}

      {section === 'tiers' &&
        KIT.tiers.map((tier) => (
          <Card key={tier.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{tier.name_ar ?? tier.name}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                <span>{tier.price != null ? `${tier.price.toLocaleString('en-US')} ${tier.currency ?? 'EGP'}` : '—'}</span>
                {tier.pages && (
                  <span>
                    {tier.pages.min ?? '?'}–{tier.pages.max ?? '?'} {t('websites.pages')}
                  </span>
                )}
                {tier.timeline_days && (
                  <span>
                    {tier.timeline_days} {t('websites.days')}
                  </span>
                )}
                <span>{stackName(tier.stack_id)}</span>
              </div>
              {tier.price_note_ar && <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{tier.price_note_ar}</p>}
              {tier.design_limits_ar && (
                <ul className="list-inside list-disc text-sm leading-relaxed text-[var(--foreground)]">
                  {tier.design_limits_ar.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}

      {section === 'stacks' &&
        KIT.stacks.map((stack) => (
          <Card key={stack.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{stack.name_ar ?? stack.name}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              {stack.why_ar && <p className="text-sm leading-relaxed text-[var(--foreground)]">{stack.why_ar}</p>}
              {stack.structure && stack.structure.length > 0 && (
                <div className="crm-stack">
                  <div className="text-xs font-medium text-[var(--muted-foreground)]">{t('websites.stackStructure')}</div>
                  {/* The tree is a folder tree: monospaced, left to right, and its alignment kept, because
                      the column of arrows is what makes it readable. */}
                  <ul dir="ltr" className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] text-start">
                    {stack.structure.map((line) => (
                      <li key={line} className="whitespace-pre font-mono-tech text-xs leading-relaxed text-[var(--foreground)]">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        ))}

      {section === 'gates' &&
        KIT.gates.map((gate) => (
          <Card key={gate.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{gate.name_ar ?? gate.id}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <ol className="list-inside list-decimal text-sm leading-relaxed text-[var(--foreground)]">
                {(gate.defects ?? []).map((defect) => (
                  <li key={defect.id}>{defect.title_ar}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ))}

      {section === 'client' && (
        <div className="section-stack">
          <Card className="crm-panel">
            <CardHeader>
              <CardTitle>{t('websites.client.tax')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <p className="text-sm leading-relaxed text-[var(--foreground)]">{KIT.client_facing.tax?.line_ar ?? '—'}</p>
              {KIT.client_facing.tax?.decision_ar && (
                <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{KIT.client_facing.tax.decision_ar}</p>
              )}
            </CardContent>
          </Card>
          {KIT.contracts.map((contract) => (
            <Card key={contract.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{contract.name_ar ?? contract.title_ar ?? contract.id}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                {contract.requires_lawyer_review && (
                  <StatusText tone="error" wrap>
                    {t('websites.client.lawyerReview')}
                  </StatusText>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
