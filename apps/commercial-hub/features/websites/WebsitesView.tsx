import { useMemo, useState } from 'react';
import {
  Boxes,
  Bug,
  Calculator,
  FileSignature,
  LayoutGrid,
  Layers,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { Button, FormField, EmptyState, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
import { Checkbox } from '@aqar/ui/choice';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { PromptExamples } from './PromptExamples';
import { QuoteBuilder } from './QuoteBuilder';
import { FormGrid, Grid, Inset, Page } from '@aqar/ui/layout';
import { TabNav } from '@aqar/ui/tab-nav';
import { DataPagination } from '@aqar/ui/data-workspace';
import {
  DataCard,
  FilterCard,
  RecordItem,
  RecordList,
  SectionCard,
  SummaryCard,
  SummaryGrid,
  usePagedList,
} from '@aqar/ui/workspace';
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
 * The Websites module: one row of sections, and under it only what the open section is about.
 *
 * The first three sections are about one discipline: its skill, what it owns and hands over, its own
 * errors and its own prompt. The discipline is chosen inside them, on the summary cards or in the
 * filter card, because the rest (tiers, stacks, the gate, the client material) belongs to no
 * discipline and a selector over them would do nothing.
 *
 * Everything is read from data/kit.export.json.
 */

const DISCIPLINE_SECTIONS = ['overview', 'errors', 'prompt'] as const;
const KIT_SECTIONS = ['quote', 'tiers', 'stacks', 'gates', 'client'] as const;
type Section = (typeof DISCIPLINE_SECTIONS)[number] | (typeof KIT_SECTIONS)[number];

const SECTION_ICON: Record<Section, LucideIcon> = {
  overview: LayoutGrid,
  errors: Bug,
  prompt: Sparkles,
  quote: Calculator,
  tiers: Layers,
  stacks: Boxes,
  gates: ShieldCheck,
  client: FileSignature,
};

export function WebsitesView({ actions }: { actions?: React.ReactNode }) {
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

  const selectDiscipline = (next: string) => {
    setDisciplineId(next);
    // Both error filters name something from the discipline that was on screen. Carried into another
    // one they filter every error out, and the search box is the worse of the two because nothing on
    // screen shows it.
    setBuilderId('');
    setSearch('');
  };
  const disciplineSelect = (
    <Select value={disciplineId} onValueChange={selectDiscipline} aria-label={t('websites.discipline')}>
      {disciplines.map((entry) => (
        <option key={entry.id} value={entry.id}>
          {entry.name}
        </option>
      ))}
    </Select>
  );
  const { rows: errorRows, pagination } = usePagedList(scopedErrors, 15, `${disciplineId}|${builderId}|${search}`);

  return (
    <Page
      title={t('websites.title')}
      subtitle={t('websites.subtitle')}
      actions={actions}
      headerChildren={
        <p className="w-fit text-2xs text-[var(--muted-foreground)]" dir="ltr">
          kit {stamp.version} · {stamp.checksum.slice(0, 12)}
        </p>
      }
    >
      <TabNav
        tabs={[...DISCIPLINE_SECTIONS, ...KIT_SECTIONS].map((id) => ({
          id,
          label: t(`websites.section.${id}`),
          icon: SECTION_ICON[id],
        }))}
        activeTab={section}
        onChange={(id) => setSection(id as Section)}
        ariaLabel={t('websites.sections')}
      />

      {section === 'overview' && (
        <SummaryGrid label={t('websites.discipline')}>
          {disciplines.map((entry) => (
            <SummaryCard
              key={entry.id}
              label={entry.name}
              value={counts[entry.id] ?? 0}
              unit={t('websites.knownErrors')}
              pressed={disciplineId === entry.id}
              onClick={() => selectDiscipline(entry.id)}
            />
          ))}
        </SummaryGrid>
      )}

      {section === 'overview' && discipline && (
        <SectionCard
          title={disciplineName(disciplineId, locale)}
          description={discipline.skill_md ? <bdi>{discipline.skill_md}</bdi> : undefined}
        >
          <Grid columns={2}>
            {discipline.scope_in_ar && (
              <Inset>
                <h3 className="text-xs font-semibold">{t('websites.scopeIn')}</h3>
                <ul className="list-inside list-disc text-sm leading-relaxed">
                  {discipline.scope_in_ar.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </Inset>
            )}
            <Inset>
              <h3 className="text-xs font-semibold">{t('websites.scopeOut')}</h3>
              <ul className="list-inside list-disc text-sm leading-relaxed text-[var(--muted-foreground)]">
                {outOfScopeWithOwners(disciplineId, locale).map((line) => (
                  <li key={line.text}>
                    {line.text}{' '}
                    {line.ownerName && (
                      <button
                        type="button"
                        className="rounded-[var(--radius)] text-[var(--accent-text)] underline focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
                        onClick={() => {
                          if (line.ownerId) selectDiscipline(line.ownerId);
                        }}
                      >
                        {t('websites.ownedBy')} {line.ownerName}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Inset>
          </Grid>
          {discipline.rules_ar && discipline.rules_ar.length > 0 && (
            <details className="text-sm text-[var(--muted-foreground)]">
              <summary className="cursor-pointer">{t('websites.rules')}</summary>
              <ul className="list-inside list-disc leading-relaxed">
                {discipline.rules_ar.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          )}
          {discipline.gate_ids && discipline.gate_ids.length > 0 && (
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('websites.gates')}:{' '}
              {discipline.gate_ids.map((id) => KIT.gates.find((gate) => gate.id === id)?.name_ar ?? id).join('، ')}
            </p>
          )}
        </SectionCard>
      )}

      {section === 'errors' && (
        <>
          <FilterCard
            search={<SearchInput value={search} onChange={setSearch} placeholder={t('websites.searchHint')} />}
          >
            {disciplineSelect}
            <Select value={builderId} onValueChange={setBuilderId} aria-label={t('websites.prompt.builder')}>
              <option value="">{t('websites.allBuilders')}</option>
              {builders.map((builder) => (
                <option key={builder.id} value={builder.id}>
                  {builder.name}
                </option>
              ))}
            </Select>
          </FilterCard>
          <DataCard
            title={disciplineName(disciplineId, locale)}
            description={`${scopedErrors.length} / ${counts[disciplineId] ?? disciplineErrors.length} ${t('websites.results')}`}
            empty={scopedErrors.length === 0 ? <EmptyState icon={Bug} title={t('websites.noResults')} /> : null}
          >
            <RecordList label={t('websites.section.errors')}>
              {errorRows.map((error) => (
                <RecordItem
                  key={error.id}
                  title={error.title_ar}
                  detail={error.origin === 'discipline' ? t('websites.disciplineOnly') : builderName(error.builderId)}
                  status={error.severity && <StatusText tone="neutral">{error.severity}</StatusText>}
                >
                  <div className="crm-stack" data-space="tight">
                    {error.symptom_ar && <p className="text-sm leading-relaxed">{error.symptom_ar}</p>}
                    {error.cause_ar && (
                      <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{error.cause_ar}</p>
                    )}
                    {error.fix_ar && <p className="text-sm leading-relaxed">{error.fix_ar}</p>}
                    {error.guard && (
                      <Inset surface="muted">
                        <p dir="ltr" className="text-start text-xs leading-relaxed text-[var(--muted-foreground)]">
                          {error.guard}
                        </p>
                      </Inset>
                    )}
                  </div>
                </RecordItem>
              ))}
            </RecordList>
          </DataCard>
          {scopedErrors.length > 0 && <DataPagination {...pagination} locale={locale === 'en' ? 'en' : 'ar'} />}
        </>
      )}

      {section === 'prompt' && (
        <SectionCard
          title={
            <>
              {t('websites.prompt.title')} · {disciplineName(disciplineId)}
            </>
          }
        >
          <FormGrid>
            <FormField label={t('websites.discipline')}>{disciplineSelect}</FormField>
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
          </FormGrid>
          {stackMismatch && (
            <StatusText tone="warning" wrap>
              {t('websites.prompt.stackMismatch')}
            </StatusText>
          )}
          {promptAddons.length > 0 && (
            <div className="crm-stack">
              <div className="text-xs font-medium text-[var(--muted-foreground)]">
                {t('websites.prompt.addonsLabel')}
              </div>
              <Grid columns={2} density="compact">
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
              </Grid>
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
        </SectionCard>
      )}

      {section === 'prompt' && <PromptExamples />}

      {section === 'quote' && <QuoteBuilder />}

      {section === 'tiers' && (
        <Grid columns={2}>
          {KIT.tiers.map((entry) => (
            <SectionCard
              key={entry.id}
              title={entry.name_ar ?? entry.name}
              description={
                <>
                  <bdi>{entry.price != null ? `${formatNumber(entry.price)} ${entry.currency ?? 'EGP'}` : '—'}</bdi>
                  {entry.pages && (
                    <>
                      {' · '}
                      <bdi>{`${entry.pages.min ?? '?'}–${entry.pages.max ?? '?'}`}</bdi> {t('websites.pages')}
                    </>
                  )}
                  {entry.timeline_days && ` · ${entry.timeline_days} ${t('websites.days')}`} ·{' '}
                  {stackName(entry.stack_id)}
                </>
              }
            >
              {entry.price_note_ar && (
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{entry.price_note_ar}</p>
              )}
              {entry.design_limits_ar && (
                <ul className="list-inside list-disc text-sm leading-relaxed">
                  {entry.design_limits_ar.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </SectionCard>
          ))}
        </Grid>
      )}

      {section === 'stacks' && (
        <Grid columns={2}>
          {KIT.stacks.map((stack) => (
            <SectionCard key={stack.id} title={stack.name_ar ?? stack.name}>
              {stack.why_ar && <p className="text-sm leading-relaxed">{stack.why_ar}</p>}
              {stack.structure && stack.structure.length > 0 && (
                <div className="crm-stack">
                  <div className="text-xs font-medium text-[var(--muted-foreground)]">
                    {t('websites.stackStructure')}
                  </div>
                  {/* The tree is a folder tree: monospaced, left to right, and its alignment kept, because
                      the column of arrows is what makes it readable. It scrolls inside its own box. */}
                  <Inset>
                    <ul dir="ltr" className="overflow-x-auto text-start">
                      {stack.structure.map((line) => (
                        <li key={line} className="whitespace-pre font-mono-tech text-xs leading-relaxed">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </Inset>
                </div>
              )}
            </SectionCard>
          ))}
        </Grid>
      )}

      {section === 'gates' && (
        <Grid columns={2}>
          {KIT.gates.map((gate) => (
            <SectionCard key={gate.id} title={gate.name_ar ?? gate.id} count={gate.defects?.length}>
              <ol className="list-inside list-decimal text-sm leading-relaxed">
                {(gate.defects ?? []).map((defect) => (
                  <li key={defect.id}>{defect.title_ar}</li>
                ))}
              </ol>
            </SectionCard>
          ))}
        </Grid>
      )}

      {section === 'client' && (
        <>
          <SectionCard title={t('websites.client.tax')}>
            <p className="text-sm leading-relaxed">{KIT.client_facing.tax?.line_ar ?? '—'}</p>
            {KIT.client_facing.tax?.decision_ar && (
              <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
                {KIT.client_facing.tax.decision_ar}
              </p>
            )}
          </SectionCard>
          <DataCard title={t('websites.client.contracts')}>
            <RecordList label={t('websites.client.contracts')}>
              {KIT.contracts.map((contract) => (
                <RecordItem
                  key={contract.id}
                  title={contract.name_ar ?? contract.title_ar ?? contract.id}
                  status={
                    contract.requires_lawyer_review && (
                      <StatusText tone="error" wrap>
                        {t('websites.client.lawyerReview')}
                      </StatusText>
                    )
                  }
                />
              ))}
            </RecordList>
          </DataCard>
        </>
      )}
    </Page>
  );
}
