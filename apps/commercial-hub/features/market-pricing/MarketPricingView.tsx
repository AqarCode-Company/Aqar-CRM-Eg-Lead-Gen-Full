'use client';
import { DataCard, RecordItem, RecordList, SectionCard, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import { useEffect, useMemo, useState } from 'react';
import { Tags } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatDateOnly, formatNumber } from '@aqar/ui/formatting';
import { PageHeader } from '@aqar/ui/page-header';
import { fetchRecordCard } from '@aqar/api-client';
import { RecordName } from '@aqar/ui/shell';
import { useScope } from '@aqar/ui/shell/scope';
import { EmptyState, StatusText } from '@aqar/ui/primitives';
import { pricingCopy } from './pricingCopy';
import { getMarketPricing, type CompetitorPrice, type MarketPricing, type PricedSystem, type PriceUnit } from './pricingService';

const day = (value: string, locale: 'ar' | 'en') => formatDateOnly(new Date(`${value}T12:00:00Z`), locale);

/**
 * For the market chosen in the header: our price for each service beside what competitors charge for
 * the same service in the same unit, our packages with what the client saves, and our dated offers.
 */
export function MarketPricingView() {
  const { locale } = useI18n();
  const copy = pricingCopy(locale);
  const scope = useScope();
  const [data, setData] = useState<MarketPricing | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    if (!scope.market) return;
    const request = guard.begin();
    setError(null);
    setData(null);
    getMarketPricing({ market: scope.market })
      .then((next) => {
        if (guard.isCurrent(request)) setData(next);
      })
      .catch((err) => {
        if (guard.isCurrent(request)) setError(err);
      });
  }, [scope.market, reload, guard]);

  const header = <PageHeader title={copy.title} subtitle={copy.subtitle} />;
  if (!scope.market) {
    return (
      <div className="crm-page-stack">
        {header}
        <EmptyState headingLevel={2} icon={Tags} title={copy.chooseMarket} description={copy.chooseMarketBody} />
      </div>
    );
  }

  const name = (row: { nameAr: string; nameEn: string }) => (locale === 'ar' ? row.nameAr : row.nameEn);
  const money = (amount: number, currency = 'EGP') => `${formatNumber(amount)} ${currency === 'EGP' ? copy.egp : currency}`;
  const unitName = (unit: PriceUnit | null) => copy.units[unit ?? 'unknown'];

  const priceText = (price: CompetitorPrice) => {
    if (price.unit === 'free' || price.unit === 'on_request') return unitName(price.unit);
    if (price.min === null) return unitName(price.unit);
    const range =
      price.max !== null && price.max !== price.min
        ? `${formatNumber(price.min)}–${formatNumber(price.max)}`
        : formatNumber(price.min);
    const currency = price.unit === 'percent_of_booking' ? '%' : price.currency === 'EGP' ? copy.egp : (price.currency ?? '');
    return `${range} ${currency} · ${unitName(price.unit)}`;
  };

  const systemCard = (system: PricedSystem) => (
    <SectionCard
      key={system.id}
      title={name(system)}
      description={
        system.service
          ? `${copy.ours}: ${name(system.service)} · ${money(system.service.priceEgp)} · ${unitName(system.service.unit)}`
          : copy.noService
      }
      actions={
        system.position ? (
          <StatusText tone={system.position === 'highest' ? 'warning' : system.position === 'lowest' ? 'info' : 'success'}>
            {copy.positions[system.position]}
          </StatusText>
        ) : undefined
      }
    >
      <p className="text-xs text-[var(--muted-foreground)]">
        {copy.competitorsCount(formatNumber(system.competitorsPriced))}
        {system.competitorsOnRequest > 0 && ` · ${copy.onRequest(formatNumber(system.competitorsOnRequest))}`}
        {system.competitorsFree > 0 && ` · ${copy.free(formatNumber(system.competitorsFree))}`}
      </p>
      {system.units.length > 0 && (
        <RecordList label={`${copy.market}: ${name(system)}`}>
          {system.units.map((unit) => (
            <RecordItem
              key={unit.unit}
              title={unitName(unit.unit)}
              detail={`${copy.from} ${money(unit.min)} · ${copy.middle} ${money(unit.median)} · ${copy.to} ${money(unit.max)}`}
              status={<span className="text-xs">{copy.competitorsCount(formatNumber(unit.count))}</span>}
            />
          ))}
        </RecordList>
      )}
      {system.foreign.length > 0 && (
        <p className="text-xs">
          {copy.foreign}:{' '}
          {system.foreign.map((row) => `${row.competitor} ${formatNumber(row.amount)} ${row.currency} (${unitName(row.unit)})`).join(' · ')}
        </p>
      )}
      {system.offers.length > 0 && (
        <p className="text-xs">
          {copy.offers}:{' '}
          {system.offers
            .map(
              (offer) =>
                `${offer.competitor}${offer.packageName ? ` (${offer.packageName})` : ''} ${offer.amount !== null ? formatNumber(offer.amount) : '—'} ${copy.instead} ${formatNumber(offer.regular)}${offer.endsOn ? ` ${offer.ended ? copy.ended : copy.until} ${day(offer.endsOn, locale)}` : ''}`,
            )
            .join(' · ')}
        </p>
      )}
      {system.prices.length ? (
        <details>
          <summary className="cursor-pointer text-xs">
            {copy.allPrices} ({formatNumber(system.prices.length)})
          </summary>
          <RecordList label={`${copy.allPrices}: ${name(system)}`}>
            {system.prices.map((price) => (
              <RecordItem
                key={price.id}
                title={
                  <span dir="auto">
                    <RecordName kind="competitor" id={price.competitorId} name={price.competitor} load={fetchRecordCard} />
                    {price.packageName ? ` · ${price.packageName}` : ''}
                  </span>
                }
                detail={
                  <>
                    <p>{priceText(price)}</p>
                    {price.conditions && <p dir="auto">{price.conditions}</p>}
                    {price.sourceUrl && (
                      <p>
                        {copy.source}:{' '}
                        <a href={price.sourceUrl} target="_blank" rel="noopener noreferrer">
                          {day(price.observedOn, locale)}
                        </a>
                      </p>
                    )}
                  </>
                }
                status={
                  <StatusText tone={price.status === 'verified' ? 'success' : 'warning'}>
                    {copy.statuses[price.status] ?? price.status}
                  </StatusText>
                }
              />
            ))}
          </RecordList>
        </details>
      ) : (
        <p className="text-xs text-[var(--muted-foreground)]">{copy.noPrices}</p>
      )}
    </SectionCard>
  );

  const running = data?.promotions.filter((promotion) => promotion.state === 'running').length ?? 0;
  const priced = new Set(data?.systems.flatMap((system) => system.prices.filter((price) => price.min !== null).map((price) => price.competitor)) ?? []).size;

  return (
    <div className="crm-page-stack">
      {header}
      {data && (
        <SummaryGrid label={copy.figures}>
          <SummaryCard label={copy.systems} value={formatNumber(data.systems.filter((system) => system.prices.length > 0).length)} />
          <SummaryCard label={copy.priced} value={formatNumber(priced)} />
          <SummaryCard label={copy.packages} value={formatNumber(data.packages.length)} />
          <SummaryCard label={copy.running} value={formatNumber(running)} />
        </SummaryGrid>
      )}
      <DataCard
        title={copy.comparison}
        loading={!data && !error}
        loadingRows={6}
        error={error ? copy.loadFailed : null}
        onRetry={() => setReload((count) => count + 1)}
        empty={
          data && data.systems.length === 0 ? (
            <EmptyState headingLevel={2} icon={Tags} title={copy.noPrices} description={copy.chooseMarketBody} />
          ) : null
        }
        flush
      >
        <div className="crm-stack">
          {data?.systems.map(systemCard)}
          {data && data.unassignedPrices > 0 && (
            <p className="text-xs text-[var(--muted-foreground)]">{copy.unassigned(formatNumber(data.unassignedPrices))}</p>
          )}
        </div>
      </DataCard>
      {data && (
        <SectionCard title={copy.packagesTitle}>
          {data.packages.length ? (
            <RecordList label={copy.packagesTitle}>
              {data.packages.map((item) => (
                <RecordItem
                  key={item.id}
                  title={<span dir="auto">{name(item)}</span>}
                  detail={
                    <>
                      {item.summaryAr && <p dir="auto">{item.summaryAr}</p>}
                      <p>
                        {money(item.priceEgp)}
                        {item.partsEgp !== null && ` · ${copy.parts} ${money(item.partsEgp)}`}
                        {` · ${copy.floor} ${money(item.floorEgp)}`}
                        {` · ${copy.days(formatNumber(item.deliveryDays))}`}
                      </p>
                    </>
                  }
                  status={
                    item.savingEgp !== null && item.savingEgp > 0 ? (
                      <StatusText tone="success">
                        {copy.saving} {money(item.savingEgp)}
                      </StatusText>
                    ) : undefined
                  }
                />
              ))}
            </RecordList>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">{copy.noPackages}</p>
          )}
        </SectionCard>
      )}
      {data && (
        <SectionCard title={copy.promotionsTitle} description={copy.maxOffer(formatNumber(data.maxOfferPercent))}>
          {data.promotions.length ? (
            <RecordList label={copy.promotionsTitle}>
              {data.promotions.map((promotion) => (
                <RecordItem
                  key={promotion.id}
                  title={<span dir="auto">{promotion.nameAr}</span>}
                  detail={
                    <>
                      <p>
                        {promotion.kind === 'percent' ? `${formatNumber(promotion.value)}%` : money(promotion.value)}
                        {` · ${day(promotion.startsOn, locale)} – ${day(promotion.endsOn, locale)}`}
                        {` · ${copy.uses(formatNumber(promotion.uses), promotion.maxUses ? formatNumber(promotion.maxUses) : null)}`}
                      </p>
                      {promotion.conditionsAr.length > 0 && <p dir="auto">{promotion.conditionsAr.join(' · ')}</p>}
                    </>
                  }
                  status={
                    <StatusText tone={promotion.state === 'running' ? 'success' : promotion.state === 'upcoming' ? 'info' : 'neutral'}>
                      {copy.states[promotion.state]}
                    </StatusText>
                  }
                />
              ))}
            </RecordList>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">{copy.noPromotions}</p>
          )}
        </SectionCard>
      )}
    </div>
  );
}
