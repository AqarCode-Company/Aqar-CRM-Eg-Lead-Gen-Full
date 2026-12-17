import { useMemo, useState } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, Select, StatusText } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import { buildPrompt, loadKit } from './websitesData';

/**
 * The Websites module: the delivery kit, inside the app he actually opens.
 *
 * The content is read from one data file (websitesData.loadKit) and rendered, never restated here, so
 * a price or an error library changes in one place. The prompt generator is the part that gets used:
 * pick the tier, the stack, the discipline and the builder, and the prompt arrives already carrying the
 * errors that builder is known to produce.
 */

const TABS = ['tiers', 'stacks', 'disciplines', 'errors', 'prompt'] as const;
type WebsitesTab = (typeof TABS)[number];

export function WebsitesView() {
  const { t } = useI18n();
  const kit = useMemo(() => loadKit(), []);
  const [tab, setTab] = useState<WebsitesTab>('tiers');
  const [search, setSearch] = useState('');
  const [tierId, setTierId] = useState(kit.tiers[0]?.id ?? '');
  const [stackId, setStackId] = useState(kit.stacks[0]?.id ?? '');
  const [disciplineId, setDisciplineId] = useState(kit.disciplines[0]?.id ?? '');
  const [builderId, setBuilderId] = useState(kit.builders[0]?.id ?? '');
  const [copied, setCopied] = useState(false);

  const prompt = buildPrompt(kit, { tierId, stackId, disciplineId, builderId });

  const errors = kit.errors.filter((error) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [error.title, error.cause, error.fix].join(' ').toLowerCase().includes(needle);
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
      </header>

      <div className="flex flex-wrap gap-[var(--space-2)]">
        {TABS.map((entry) => (
          <Button
            key={entry}
            size="sm"
            variant={tab === entry ? 'primary' : 'secondary'}
            onClick={() => setTab(entry)}
          >
            {t(`websites.tabs.${entry}`)}
          </Button>
        ))}
      </div>

      {tab === 'tiers' && (
        <div className="section-stack">
          {kit.tiers.map((tier) => (
            <Card key={tier.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{tier.name}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                  <span>{tier.priceEgp.toLocaleString('en-US')} {t('websites.egp')}</span>
                  <span>{tier.pages} {t('websites.pages')}</span>
                  <span>{tier.days} {t('websites.days')}</span>
                  <span>{kit.stacks.find((stack) => stack.id === tier.stackId)?.name ?? '—'}</span>
                </div>
                <p className="text-sm text-[var(--foreground)]">{tier.designLimit}</p>
                <ul className="list-inside list-disc text-sm leading-6 text-[var(--muted-foreground)]">
                  {tier.includes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === 'stacks' && (
        <div className="section-stack">
          {kit.stacks.map((stack) => (
            <Card key={stack.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{stack.name}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <p className="text-sm text-[var(--foreground)]">{stack.bestFor}</p>
                <div className="flex flex-wrap gap-[var(--space-2)] text-xs text-[var(--muted-foreground)]" dir="ltr">
                  {stack.structure.map((part) => (
                    <code key={part} className="rounded border border-[var(--border)] bg-[var(--canvas)] px-[var(--space-2)] py-[var(--space-1)]">
                      {part}
                    </code>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === 'disciplines' && (
        <div className="section-stack">
          {kit.disciplines.map((discipline) => (
            <Card key={discipline.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{discipline.name}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="text-xs text-[var(--muted-foreground)]" dir="ltr">{discipline.skill}</div>
                <p className="text-sm text-[var(--foreground)]">{discipline.scope}</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {t('websites.outOfScope')}: {discipline.outOfScope.join('، ')}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === 'errors' && (
        <div className="section-stack">
          <Card className="card-anatomy">
            <CardContent className="card-rows">
              <FormField label={t('websites.search')}>
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('websites.searchHint')} />
              </FormField>
              <div className="text-xs text-[var(--muted-foreground)]">
                {errors.length} {t('websites.results')}
              </div>
            </CardContent>
          </Card>
          {errors.map((error) => (
            <Card key={error.id} className="card-anatomy">
              <CardHeader>
                <CardTitle>{error.title}</CardTitle>
              </CardHeader>
              <CardContent className="card-rows">
                <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                  <span>{kit.disciplines.find((d) => d.id === error.disciplineId)?.name ?? '—'}</span>
                  <span>{kit.builders.find((b) => b.id === error.builder)?.name ?? error.builder}</span>
                </div>
                <p className="text-sm leading-6 text-[var(--foreground)]">{error.cause}</p>
                <p className="text-sm leading-6 text-[var(--muted-foreground)]">{error.fix}</p>
              </CardContent>
            </Card>
          ))}
          {errors.length === 0 && (
            <Card className="card-anatomy">
              <CardContent className="p-[var(--space-4)] text-sm text-[var(--muted-foreground)]">{t('websites.noResults')}</CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === 'prompt' && (
        <div className="section-stack">
          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{t('websites.prompt.title')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <div className="grid gap-[var(--space-3)] md:grid-cols-2">
                <FormField label={t('websites.prompt.tier')}>
                  <Select value={tierId} onValueChange={setTierId}>
                    {kit.tiers.map((tier) => (
                      <option key={tier.id} value={tier.id}>{tier.name}</option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('websites.prompt.stack')}>
                  <Select value={stackId} onValueChange={setStackId}>
                    {kit.stacks.map((stack) => (
                      <option key={stack.id} value={stack.id}>{stack.name}</option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('websites.prompt.discipline')}>
                  <Select value={disciplineId} onValueChange={setDisciplineId}>
                    {kit.disciplines.map((discipline) => (
                      <option key={discipline.id} value={discipline.id}>{discipline.name}</option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('websites.prompt.builder')}>
                  <Select value={builderId} onValueChange={setBuilderId}>
                    {kit.builders.map((builder) => (
                      <option key={builder.id} value={builder.id}>{builder.name}</option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <p className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] text-sm leading-6">
                {prompt}
              </p>
              <div className="flex items-center gap-[var(--space-2)]">
                <Button size="sm" onClick={() => void copy()}>{t('websites.prompt.copy')}</Button>
                {copied && <StatusText tone="success">{t('websites.prompt.copied')}</StatusText>}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
