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
} from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import { PromptExamples } from './PromptExamples';
import { QuoteBuilder } from './QuoteBuilder';
import {
  KIT,
  boundaryLine,
  buildersForDiscipline,
  buildPrompt,
  builderName,
  disciplineList,
  disciplineName,
  errorCountByDiscipline,
  errorsForDiscipline,
  kitStamp,
  outOfScopeWithOwners,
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
  const { t } = useI18n();
  const stamp = kitStamp();
  const disciplines = useMemo(() => disciplineList(), []);
  const counts = useMemo(() => errorCountByDiscipline(), []);
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id ?? '');
  const [section, setSection] = useState<Section>('overview');
  const [builderId, setBuilderId] = useState('');
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const discipline = KIT.disciplines.find((entry) => entry.id === disciplineId);
  const disciplineErrors = errorsForDiscipline(disciplineId);
  const builders = buildersForDiscipline(disciplineId);
  const scopedErrors = disciplineErrors.filter((error) => {
    // A discipline-level error applies whatever tool is used, so the builder filter never hides it.
    if (builderId && error.origin === 'builder' && error.builderId !== builderId) return false;
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [error.title_ar, error.symptom_ar, error.cause_ar, error.fix_ar].join(' ').toLowerCase().includes(needle);
  });

  const prompt = buildPrompt({
    builderId: builderId || builders[0]?.id || KIT.builders[0]?.id || '',
    tierId: KIT.tiers[0]?.id ?? '',
    stackId: KIT.stacks[0]?.id ?? '',
    disciplineId,
    addonIds: [],
  });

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
      <header className="space-y-1">
        <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('websites.title')}</h1>
        <p className="text-sm text-[var(--muted-foreground)]">{t('websites.subtitle')}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]" dir="ltr">
          kit {stamp.version} · {stamp.checksum.slice(0, 12)}
        </p>
      </header>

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
          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{discipline.name_ar ?? discipline.name_en ?? discipline.id}</CardTitle>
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
                  <ul className="mt-[var(--space-1)] list-inside list-disc text-sm leading-6 text-[var(--foreground)]">
                    {discipline.scope_in_ar.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('websites.scopeOut')}</div>
                <ul className="mt-[var(--space-1)] list-inside list-disc text-sm leading-6 text-[var(--muted-foreground)]">
                  {outOfScopeWithOwners(disciplineId).map((line) => (
                    <li key={line.text}>
                      {line.text}
                      {line.ownerName && (
                        <button
                          type="button"
                          className="ms-[var(--space-2)] rounded-sm text-[var(--accent)] underline focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
                          onClick={() => {
                            if (!line.ownerId) return;
                            setDisciplineId(line.ownerId);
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
                  <ul className="mt-[var(--space-2)] list-inside list-disc leading-6">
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
          <Card className="card-anatomy">
            <CardContent className="card-rows">
              <div className="grid gap-[var(--space-3)] md:grid-cols-2">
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
                {error.symptom_ar && <p className="text-sm leading-6 text-[var(--foreground)]">{error.symptom_ar}</p>}
                {error.cause_ar && <p className="text-sm leading-6 text-[var(--muted-foreground)]">{error.cause_ar}</p>}
                {error.fix_ar && <p className="text-sm leading-6 text-[var(--foreground)]">{error.fix_ar}</p>}
                {error.guard && (
                  <p dir="ltr" className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-[var(--space-2)] text-start text-xs leading-6 text-[var(--muted-foreground)]">
                    {error.guard}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
          {scopedErrors.length === 0 && (
            <Card className="card-anatomy">
              <CardContent className="p-[var(--space-4)] text-sm text-[var(--muted-foreground)]">{t('websites.noResults')}</CardContent>
            </Card>
          )}
        </div>
      )}

      {section === 'prompt' && (
        <Card className="card-anatomy">
          <CardHeader>
            <CardTitle>
              {t('websites.prompt.title')} · {disciplineName(disciplineId)}
            </CardTitle>
          </CardHeader>
          <CardContent className="card-rows">
            <FormField label={t('websites.prompt.builder')}>
              <Select value={builderId} onValueChange={setBuilderId}>
                {builders.map((builder) => (
                  <option key={builder.id} value={builder.id}>
                    {builder.name}
                  </option>
                ))}
              </Select>
            </FormField>
            {boundaryLine(disciplineId) && (
              <p className="text-xs leading-6 text-[var(--muted-foreground)]">{boundaryLine(disciplineId)}</p>
            )}
            <p dir="ltr" className="max-h-[28rem] overflow-y-auto whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] text-start text-sm leading-6">
              {prompt}
            </p>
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
              {tier.price_note_ar && <p className="text-xs leading-6 text-[var(--muted-foreground)]">{tier.price_note_ar}</p>}
              {tier.design_limits_ar && (
                <ul className="list-inside list-disc text-sm leading-6 text-[var(--foreground)]">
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
              {stack.why_ar && <p className="text-sm leading-6 text-[var(--foreground)]">{stack.why_ar}</p>}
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
              <ol className="list-inside list-decimal text-sm leading-6 text-[var(--foreground)]">
                {(gate.defects ?? []).map((defect) => (
                  <li key={defect.id}>{defect.title_ar}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ))}

      {section === 'client' && (
        <div className="section-stack">
          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{t('websites.client.tax')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <p className="text-sm leading-6 text-[var(--foreground)]">{KIT.client_facing.tax?.line_ar ?? '—'}</p>
              {KIT.client_facing.tax?.decision_ar && (
                <p className="text-sm leading-6 text-[var(--muted-foreground)]">{KIT.client_facing.tax.decision_ar}</p>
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
