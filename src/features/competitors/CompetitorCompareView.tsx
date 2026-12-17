import { useEffect, useMemo, useState } from 'react';
import { Columns3 } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { capabilityLabel, competitorLabel } from '../../lib/competitorLabels';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { compareCompetitors, listCompetitors } from '../../services/competitorService';
import type { Competitor, CompetitorComparisonColumn } from '../../types/competitor';
import { Table } from '../../components/ui/Controls';
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusText,
} from '../../components/ui/Primitives';

/**
 * Side-by-side comparison of two to four competitors.
 *
 * Every cell is a value one of those records actually holds. Where a competitor has no row for an
 * attribute the cell says so, because "no record" and "no capability" are different facts.
 */
export function CompetitorCompareView({ refreshTick }: { refreshTick: number }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [columns, setColumns] = useState<CompetitorComparisonColumn[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    void listCompetitors(user.uid, {})
      .then((rows) => {
        if (guard.isCurrent(requestId)) setCompetitors(rows);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, refreshTick, locale, guard]);

  const toggle = (id: string) => {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id);
      if (current.length >= 4) return current;
      return [...current, id];
    });
    setColumns(null);
  };

  const compare = async () => {
    if (!user || selected.length < 2) return;
    setComparing(true);
    setError(null);
    try {
      setColumns(await compareCompetitors(user.uid, selected));
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setComparing(false);
    }
  };

  const typeLabel = (value: string | null): string => {
    switch (value) {
      case 'agency':
        return t('competitors.typeAgency');
      case 'saas_local':
        return t('competitors.typeSaasLocal');
      case 'saas_foreign':
        return t('competitors.typeSaasForeign');
      case 'freelancer':
        return t('competitors.typeFreelancer');
      case 'reseller':
        return t('competitors.typeReseller');
      default:
        return t('competitors.typeOther');
    }
  };

  const triLabel = (state: string): string =>
    state === 'yes'
      ? t('competitors.triYes')
      : state === 'partial'
        ? t('competitors.triPartial')
        : state === 'no'
          ? t('competitors.triNo')
          : t('competitors.triUnknown');

  const priceText = (entry: CompetitorComparisonColumn['pricing'][number]): string => {
    if (entry.amountMin != null) {
      const range =
        entry.amountMax != null && entry.amountMax !== entry.amountMin
          ? `${entry.amountMin}–${entry.amountMax}`
          : `${entry.amountMin}`;
      return `${range} ${entry.currency ?? ''}`.trim();
    }
    return entry.rawText ?? '—';
  };

  if (loading) return <LoadingState rows={6} />;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <Columns3 className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-lg font-semibold tracking-tight">{t('competitors.compareTitle')}</h2>
        </div>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          {t('competitors.compareSubtitle')}
        </p>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {competitors.map((competitor) => (
            <label key={competitor.id} className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={selected.includes(competitor.id)}
                onCheckedChange={() => toggle(competitor.id)}
                aria-label={competitor.displayName}
              />
              <span>{competitor.displayName}</span>
            </label>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-3">
          <Button loading={comparing} disabled={selected.length < 2} onClick={compare}>
            {t('competitors.compareAction')}
          </Button>
          <span className="text-xs text-[var(--muted-foreground)]">
            {t('competitors.compareSelected')}: {selected.length} / 4
          </span>
        </div>

        {error && <p className="mt-2 text-xs text-[var(--error)]">{error}</p>}
      </Card>

      {!columns && (
        <EmptyState
          icon={Columns3}
          title={t('competitors.compareEmptyTitle')}
          description={t('competitors.compareEmptyBody')}
        />
      )}

      {columns && columns.length > 0 && (
        <Card className="p-0">
          <Table className="text-xs" containerClassName="max-h-[min(70vh,calc(100dvh-24rem))]">
            <thead>
              <tr className="text-[var(--muted-foreground)]">
                <th scope="col" className="px-3 py-2.5 text-start font-medium">
                  {t('competitors.compareAttribute')}
                </th>
                {columns.map((column) => (
                  <th key={column.id} scope="col" className="px-3 py-2.5 text-start font-medium">
                    <span className="font-semibold text-[var(--foreground)]">{column.name}</span>
                    <div className="text-[11px] font-normal">
                      {typeLabel(column.competitorType)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              <tr>
                <th scope="row" className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]">
                  {t('competitors.columnStatus')}
                </th>
                {columns.map((column) => (
                  <td key={column.id} className="px-3 py-2">
                    <StatusText tone={column.status === 'active' ? 'success' : 'warning'}>
                      {column.status === 'active'
                        ? t('competitors.statusActive')
                        : column.status === 'watch'
                          ? t('competitors.statusWatch')
                          : t('competitors.statusArchived')}
                    </StatusText>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]">
                  {t('competitors.tabServices')}
                </th>
                {columns.map((column) => (
                  <td key={column.id} className="px-3 py-2">
                    {column.services.length ? column.services.join(' · ') : t('competitors.noDataYet')}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]">
                  {t('competitors.serviceMarkets')}
                </th>
                {columns.map((column) => (
                  <td key={column.id} className="px-3 py-2">
                    {column.markets.length ? column.markets.join(' · ') : t('competitors.noDataYet')}
                  </td>
                ))}
              </tr>
              {Array.from(
                new Set(columns.flatMap((column) => Object.keys(column.capabilities))),
              ).map((key) => (
                <tr key={key}>
                  <th
                    scope="row"
                    className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]"
                  >
                    {capabilityLabel(
                      key,
                      columns
                        .map((column) => column.capabilities[key] as { label?: string | null } | undefined)
                        .find((flag) => flag?.label)?.label,
                      t,
                    )}
                  </th>
                  {columns.map((column) => {
                    const flag = column.capabilities[key] as
                      | { state: string; note: string | null }
                      | undefined;
                    return (
                      <td key={column.id} className="px-3 py-2" title={flag?.note ?? undefined}>
                        {flag ? triLabel(flag.state) : t('competitors.triUnknown')}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]">
                  {t('competitors.overviewPricing')}
                </th>
                {columns.map((column) => (
                  <td key={column.id} className="px-3 py-2">
                    {column.pricing.length === 0
                      ? t('competitors.noDataYet')
                      : column.pricing.map((entry, index) => (
                          <div key={`${column.id}-${index}`} className="whitespace-nowrap">
                            <span dir="ltr">{priceText(entry)}</span>
                            <span className="ms-1 text-[11px] text-[var(--muted-foreground)]">
                              {competitorLabel('billing', entry.billingPeriod, t)}
                            </span>
                          </div>
                        ))}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]">
                  {t('competitors.tabDigital')}
                </th>
                {columns.map((column) => (
                  <td key={column.id} className="px-3 py-2">
                    {column.digitalPresence ? (
                      <span>
                        {t('competitors.capBookingEngine')}:{' '}
                        {triLabel(column.digitalPresence.hasBookingEngine)}
                      </span>
                    ) : (
                      t('competitors.noDataYet')
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-3 py-2 text-start font-normal text-[var(--muted-foreground)]">
                  {t('competitors.compareMissing')}
                </th>
                {columns.map((column) => (
                  <td key={column.id} className="px-3 py-2 text-[var(--muted-foreground)]">
                    {column.missing.length ? column.missing.join(' · ') : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
