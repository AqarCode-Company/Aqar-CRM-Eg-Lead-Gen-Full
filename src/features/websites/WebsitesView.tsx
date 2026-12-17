import { useMemo, useState } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, Select, StatusText } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import {
  KIT,
  allErrors,
  buildPrompt,
  builderName,
  disciplineName,
  kitStamp,
  stackName,
  tierName,
} from './websitesData';

/**
 * The Websites module: the delivery kit, inside the app he actually opens.
 *
 * The prompt generator is the front door, because that is the daily use: pick the tool, the tier, the
 * stack and the discipline, and get a prompt that already carries the failures that tool is known for.
 * Everything else is reference he browses when a number or a boundary needs checking.
 *
 * Every word on these screens comes from data/kit.export.json. Nothing is restated here, so the kit is
 * updated by replacing one file, and the checksum is shown so a stale copy is obvious.
 */

const TABS = ['prompt', 'tiers', 'addons', 'stacks', 'disciplines', 'errors', 'gates', 'client'] as const;
type Tab = (typeof TABS)[number];

export function WebsitesView() {
  const { t } = useI18n();
  const stamp = kitStamp();
  const errors = useMemo(() => allErrors(), []);
  const [tab, setTab] = useState<Tab>('prompt');
  const [builderId, setBuilderId] = useState(KIT.builders[0]?.id ?? '');
  const [tierId, setTierId] = useState(KIT.tiers[0]?.id ?? '');
  const [stackId, setStackId] = useState(KIT.stacks[0]?.id ?? '');
  const [disciplineId, setDisciplineId] = useState(KIT.disciplines[0]?.id ?? '');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const prompt = buildPrompt({ builderId, tierId, stackId, disciplineId, addonIds });

  const filtered = errors.filter((error) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [error.title_ar, error.symptom_ar, error.cause_ar, error.fix_ar].join(' ').toLowerCase().includes(needle);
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

  return (
    <div className="section-stack">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('websites.title')}</h1>
        <p className="text-sm text-[var(--muted-foreground)]">{t('websites.subtitle')}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]" dir="ltr">
          kit {stamp.version} · {stamp.checksum.slice(0, 12)}
        </p>
      </header>

      <div className="flex flex-wrap gap-[var(--space-2)]">
        {TABS.map((entry) => (
          <Button key={entry} size="sm" variant={tab === entry ? 'primary' : 'secondary'} onClick={() => setTab(entry)}>
            {t(`websites.tabs.${entry}`)}
          </Button>
        ))}
      </div>

      {tab === 'prompt' && (
        <Card className="card-anatomy">
          <CardHeader>
            <CardTitle>{t('websites.prompt.title')}</CardTitle>
          </CardHeader>
          <CardContent className="card-rows">
            <div className="grid gap-[var(--space-3)] md:grid-cols-2">
              <FormField label={t('websites.prompt.builder')}>
                <Select value={builderId} onValueChange={setBuilderId}>
                  {KIT.builders.map((builder) => (
                    <option key={builder.id} value={builder.id}>
                      {builder.name_ar ?? builder.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('websites.prompt.tier')}>
                <Select value={tierId} onValueChange={setTierId}>
                  {KIT.tiers.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.name_ar ?? tier.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('websites.prompt.stack')}>
                <Select value={stackId} onValueChange={setStackId}>
                  {KIT.stacks.map((stack) => (
                    <option key={stack.id} value={stack.id}>
                      {stack.name_ar ?? stack.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('websites.prompt.discipline')}>
                <Select value={disciplineId} onValueChange={setDisciplineId}>
                  {KIT.disciplines.map((discipline) => (
                    <option key={discipline.id} value={discipline.id}>
                      {discipline.name_ar ?? discipline.name_en ?? discipline.id}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <FormField label={t('websites.prompt.addons')}>
              <div className="flex flex-wrap gap-[var(--space-2)]">
                {KIT.addons.map((addon) => {
                  const on = addonIds.includes(addon.id);
                  return (
                    <Button
                      key={addon.id}
                      size="sm"
                      variant={on ? 'primary' : 'secondary'}
                      onClick={() =>
                        setAddonIds((current) =>
                          current.includes(addon.id) ? current.filter((id) => id !== addon.id) : [...current, addon.id],
                        )
                      }
                    >
                      {addon.name_ar ?? addon.name ?? addon.id}
                    </Button>
                  );
                })}
              </div>
            </FormField>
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

      {tab === 'tiers' &&
        KIT.tiers.map((tier) => (
          <Card key={tier.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{tier.name_ar ?? tier.name}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                <span>
                  {tier.price != null ? `${tier.price.toLocaleString('en-US')} ${tier.currency ?? 'EGP'}` : '—'}
                </span>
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
              {tier.includes_ar && (
                <details className="text-sm text-[var(--muted-foreground)]">
                  <summary className="cursor-pointer">{t('websites.tierIncludes')}</summary>
                  <ul className="mt-[var(--space-2)] list-inside list-disc leading-6">
                    {tier.includes_ar.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </details>
              )}
              {tier.excludes_ar && (
                <details className="text-sm text-[var(--muted-foreground)]">
                  <summary className="cursor-pointer">{t('websites.tierExcludes')}</summary>
                  <ul className="mt-[var(--space-2)] list-inside list-disc leading-6">
                    {tier.excludes_ar.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </details>
              )}
            </CardContent>
          </Card>
        ))}

      {tab === 'addons' && (
        <div className="section-stack">
          {KIT.addons.map((addon) => (
            <Card key={addon.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{addon.name_ar ?? addon.name ?? addon.id}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="text-xs text-[var(--muted-foreground)]">
                  {addon.price != null ? `${addon.price.toLocaleString('en-US')} EGP` : t('websites.priceOnRequest')}
                </div>
                {addon.price_note_ar && <p className="text-xs leading-6 text-[var(--muted-foreground)]">{addon.price_note_ar}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === 'stacks' &&
        KIT.stacks.map((stack) => (
          <Card key={stack.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{stack.name_ar ?? stack.name}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              {stack.why_ar && <p className="text-sm leading-6 text-[var(--foreground)]">{stack.why_ar}</p>}
              {stack.constraints && (
                <details className="text-sm text-[var(--muted-foreground)]">
                  <summary className="cursor-pointer">{t('websites.stackRules')}</summary>
                  <ul className="mt-[var(--space-2)] list-inside list-disc leading-6">
                    {stack.constraints.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </details>
              )}
            </CardContent>
          </Card>
        ))}

      {tab === 'disciplines' &&
        KIT.disciplines.map((discipline) => (
          <Card key={discipline.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{discipline.name_ar ?? discipline.name_en ?? discipline.id}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              {discipline.scope_in_ar && (
                <ul className="list-inside list-disc text-sm leading-6 text-[var(--foreground)]">
                  {discipline.scope_in_ar.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              {discipline.scope_out_ar && discipline.scope_out_ar.length > 0 && (
                <p className="text-xs leading-6 text-[var(--muted-foreground)]">
                  {t('websites.outOfScope')}: {discipline.scope_out_ar.join('، ')}
                </p>
              )}
              {discipline.native_error_count != null && (
                <p className="text-xs text-[var(--muted-foreground)]">
                  {discipline.native_error_count} {t('websites.knownErrors')}
                </p>
              )}
            </CardContent>
          </Card>
        ))}

      {tab === 'errors' && (
        <div className="section-stack">
          <Card className="card-anatomy">
            <CardContent className="card-rows">
              <FormField label={t('websites.search')}>
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('websites.searchHint')} />
              </FormField>
              <div className="text-xs text-[var(--muted-foreground)]">
                {filtered.length} {t('websites.results')}
              </div>
            </CardContent>
          </Card>
          {filtered.map((error) => (
            <Card key={error.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{error.title_ar}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                  <span>{builderName(error.builderId)}</span>
                  <span>{disciplineName(error.disciplineId)}</span>
                  {error.severity && <span>{error.severity}</span>}
                </div>
                {error.symptom_ar && <p className="text-sm leading-6 text-[var(--foreground)]">{error.symptom_ar}</p>}
                {error.cause_ar && <p className="text-sm leading-6 text-[var(--muted-foreground)]">{error.cause_ar}</p>}
                {error.fix_ar && <p className="text-sm leading-6 text-[var(--foreground)]">{error.fix_ar}</p>}
                {error.guard && (
                  <p className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-[var(--space-2)] text-xs leading-6 text-[var(--muted-foreground)]" dir="ltr">
                    {error.guard}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
          {filtered.length === 0 && (
            <Card className="card-anatomy">
              <CardContent className="p-[var(--space-4)] text-sm text-[var(--muted-foreground)]">{t('websites.noResults')}</CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === 'gates' &&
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

      {tab === 'client' && (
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
                <div className="text-xs text-[var(--muted-foreground)]" dir="ltr">
                  {contract.id}
                </div>
              </CardContent>
            </Card>
          ))}
          {KIT.competitors.length > 0 && (
            <Card className="card-anatomy">
              <CardHeader>
                <CardTitle>{t('websites.client.competitors')}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="flex flex-wrap gap-[var(--space-2)] text-xs text-[var(--muted-foreground)]">
                  {KIT.competitors.map((competitor) => (
                    <span key={competitor.id} className="rounded-full border border-[var(--border)] px-[var(--space-2)] py-[var(--space-1)]">
                      {competitor.name_ar ?? competitor.name ?? competitor.id}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
