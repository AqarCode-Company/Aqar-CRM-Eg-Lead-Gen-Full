'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import {
  formatAppError,
  createRequestSequenceGuard,
  capabilityLabel,
  competitorLabel,
} from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { listCompaniesByIds } from './companies';
import { getResearchReferences, stageName } from './researchCrm';
import {
  getCompetitorDetail,
  updateCompetitor,
  setCompetitorMarkets,
  removeCompanyWebsiteBuilder,
  setCompetitorLastVerified,
} from './competitorService';
import { PriceDialog } from './PriceDialog';
import type { CompetitorDetail, TriState } from './types';
import { useToast } from '@aqar/ui/toast';
import { Table } from '@aqar/ui/controls';
import { bareDomain } from '@aqar/shared-utils';
import { TabNav } from '@aqar/ui/tab-nav';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusText,
} from '@aqar/ui/primitives';
import { CompetitorFormDialog, competitorChanges } from './CompetitorFormDialog';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { PageHeaderBadge } from '@aqar/ui/page-header-badge';

const TABS = ['services', 'presence', 'digital', 'evidence', 'findings', 'links'] as const;
type DetailTab = (typeof TABS)[number];

/**
 * One competitor, read straight from the records that back it. A tab with no rows says so
 * instead of drawing a chart over nothing.
 */
export function CompetitorDetailView({
  competitorId,
  onBack,
  refreshTick,
}: {
  competitorId: string;
  onBack: () => void;
  refreshTick: number;
}) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [detail, setDetail] = useState<CompetitorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>('services');
  const [stages, setStages] = useState<Record<string, string | null>>({});
  const [reload, setReload] = useState(0);
  const [pricing, setPricing] = useState(false);
  const [editing, setEditing] = useState(false);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void getCompetitorDetail(user.uid, competitorId)
      .then((next) => {
        if (guard.isCurrent(requestId)) setDetail(next);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, competitorId, refreshTick, reload, locale, guard]);

  useEffect(() => {
    if (!user || !detail || detail.companyLinks.length === 0) return;
    let cancelled = false;
    void Promise.all([
      listCompaniesByIds(detail.companyLinks.map((link) => link.companyId)),
      getResearchReferences(user.uid),
    ])
      .then(([companies, refs]) => {
        if (cancelled) return;
        const next: Record<string, string | null> = {};
        companies.forEach((company) => {
          next[company.id] = company.currentStageCode ? stageName(refs, company.currentStageCode, locale) : null;
        });
        setStages(next);
      })
      .catch(() => {
        /* the stage column stays empty rather than guessing one */
      });
    return () => {
      cancelled = true;
    };
  }, [user, detail, locale]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn', { dateStyle: 'medium' }),
    [locale],
  );

  const classLabel = (value: string): string =>
    value === 'direct'
      ? t('competitors.classDirect')
      : value === 'indirect'
        ? t('competitors.classIndirect')
        : value === 'substitute'
          ? t('competitors.classSubstitute')
          : value;

  const verifLabel = (value: string): string =>
    value === 'verified'
      ? t('competitors.verifVerified')
      : value === 'stale'
        ? t('competitors.verifStale')
        : t('competitors.verifUnverified');

  const findingLabel = (value: string): string => {
    switch (value) {
      case 'reviewing':
        return t('competitors.findReviewing');
      case 'approved':
        return t('competitors.findApproved');
      case 'rejected':
        return t('competitors.findRejected');
      case 'converted':
        return t('competitors.findConverted');
      default:
        return t('competitors.findNew');
    }
  };

  const triLabel = (value: TriState): string => {
    switch (value) {
      case 'yes':
        return t('competitors.triYes');
      case 'partial':
        return t('competitors.triPartial');
      case 'no':
        return t('competitors.triNo');
      default:
        return t('competitors.triUnknown');
    }
  };

  if (loading) return <LoadingState rows={8} />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!detail) return null;

  const { competitor } = detail;
  const marketIds = (detail.markets ?? []).map((market) => market.id);

  return (
    <div className="crm-page-stack">
      <PageHeader
        back={{ label: t('competitors.backToDirectory'), onClick: onBack }}
        title={competitor.displayName}
        badge={
          <PageHeaderBadge tone={competitor.status === 'active' ? 'success' : 'warning'}>
            {competitor.status === 'active'
              ? t('competitors.statusActive')
              : competitor.status === 'watch'
                ? t('competitors.statusWatch')
                : t('competitors.statusArchived')}
          </PageHeaderBadge>
        }
        actions={
          <PageHeaderActions
            primary={
              <Button size="sm" onClick={() => setPricing(true)}>
                {t('competitors.recordPrice')}
              </Button>
            }
            secondary={
              <>
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  {t('competitors.edit')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    if (!user) return;
                    try {
                      await setCompetitorLastVerified(user.uid, competitor.id, new Date());
                      showToast(t('competitors.verifiedToast'), 'success');
                      setReload((n) => n + 1);
                    } catch (err) {
                      showToast(formatAppError(err, locale), 'error');
                    }
                  }}
                >
                  {t('competitors.markVerified')}
                </Button>
              </>
            }
          />
        }
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
          <span>
            {t('competitors.classificationLabel')}: {classLabel(competitor.classification)}
          </span>
          {competitor.city && <span>{competitor.city}</span>}
          <span>
            {t('competitors.fieldMarkets')}:{' '}
            {detail.markets?.length
              ? detail.markets.map((market) => (locale === 'ar' ? market.nameAr : market.nameEn)).join('، ')
              : t('competitors.everyMarket')}
          </span>
          {/^https?:\/\//i.test(competitor.website ?? '') && competitor.website && (
            <a
              href={competitor.website}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
            >
              <span dir="ltr">{bareDomain(competitor.website)}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <span>
            {t('competitors.columnLastVerified')}:{' '}
            {competitor.lastVerifiedAt
              ? dateFmt.format(competitor.lastVerifiedAt)
              : t('competitors.neverVerified')}
          </span>
        </div>
      </PageHeader>

      {competitor.notes && (
        <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
          {competitor.notes}
        </p>
      )}

      <TabNav
        ariaLabel={t('competitors.detailTabs')}
        activeTab={tab}
        onChange={(id) => setTab(id as DetailTab)}
        tabs={[
          { id: 'services', label: t('competitors.tabServices'), badge: detail.services.length },
          { id: 'presence', label: t('competitors.tabPresence'), badge: detail.marketPresence.length },
          { id: 'digital', label: t('competitors.tabDigital') },
          { id: 'evidence', label: t('competitors.tabEvidence'), badge: detail.evidence.length },
          { id: 'findings', label: t('competitors.tabFindings'), badge: detail.findings.length },
          { id: 'links', label: t('competitors.tabLinks'), badge: detail.companyLinks.length },
        ]}
      />

      {tab === 'services' &&
        (detail.services.length === 0 ? (
          <EmptyState
            icon={ExternalLink}
            title={t('competitors.noServicesTitle')}
            description={t('competitors.noServicesBody')}
            headingLevel={2}
          />
        ) : (
          <div className="crm-grid-2">
            {detail.services.map((service) => (
              <Card key={service.id} className="p-4">
                <h2 className="text-sm font-semibold">
                  {service.nameAr ?? service.nameEn ?? t('competitors.unnamedService')}
                </h2>
                <dl className="mt-2 text-xs crm-grid-2">
                  <dt className="text-[var(--muted-foreground)]">{t('competitors.servicePricingModel')}</dt>
                  <dd>{competitorLabel('pricing', service.pricingModel, t)}</dd>
                  <dt className="text-[var(--muted-foreground)]">{t('competitors.serviceDelivery')}</dt>
                  <dd>{competitorLabel('delivery', service.deliveryModel, t)}</dd>
                  <dt className="text-[var(--muted-foreground)]">{t('competitors.serviceMarkets')}</dt>
                  <dd>{service.markets.length ? service.markets.join(locale === 'ar' ? '، ' : ', ') : '—'}</dd>
                </dl>
                {service.differentiators && (
                  <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                    {service.differentiators}
                  </p>
                )}
                {Object.keys(service.capabilityFlags).length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(service.capabilityFlags).map(([key, flag]) => (
                      <li
                        key={key}
                        className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-2xs"
                        title={flag.note ?? undefined}
                      >
                        {capabilityLabel(key, (flag as { label?: string | null }).label, t)}:{' '}
                        {triLabel(flag.state)}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ))}
          </div>
        ))}

      {tab === 'presence' &&
        (detail.marketPresence.length === 0 ? (
          <EmptyState
            icon={ExternalLink}
            title={t('competitors.noPresenceTitle')}
            description={t('competitors.noPresenceBody')}
            headingLevel={2}
          />
        ) : (
          <Card>
            <Table className="crm-cell-pad text-xs">
              <thead>
                <tr className="text-[var(--muted-foreground)]">
                  <th scope="col" className="text-start font-medium">{t('competitors.presenceSegment')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.presenceProperty')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.presenceCustomer')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.presenceObserved')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {detail.marketPresence.map((row) => (
                  <tr key={row.id}>
                    <td >{row.businessSegment ?? '—'}</td>
                    <td >{row.propertyCategory ?? '—'}</td>
                    <td >{row.customerSegment ?? '—'}</td>
                    <td className="font-mono-tech">
                      {row.observedAt ? dateFmt.format(row.observedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        ))}

      {tab === 'digital' &&
        (!detail.digitalPresence ? (
          <EmptyState
            icon={ExternalLink}
            title={t('competitors.noDigitalTitle')}
            description={t('competitors.noDigitalBody')}
            headingLevel={2}
          />
        ) : (
          <Card className="crm-panel">
            <dl className="text-xs crm-grid-3">
              {[
                ['competitors.digitalWebsiteStatus', competitorLabel('sourceType', detail.digitalPresence.websiteStatus, t)],
                ['competitors.digitalBookingEngine', triLabel(detail.digitalPresence.hasBookingEngine)],
                ['competitors.digitalOnlinePayment', triLabel(detail.digitalPresence.onlinePayment)],
                ['competitors.digitalPartialPayment', triLabel(detail.digitalPresence.partialPayment)],
                ['competitors.digitalGuestPortal', triLabel(detail.digitalPresence.guestPortal)],
                ['competitors.digitalMobileApp', triLabel(detail.digitalPresence.mobileApp)],
                ['competitors.digitalChannelManager', triLabel(detail.digitalPresence.channelManager)],
              ].map(([key, value]) => {
                if (!key || !value) return null;
                return (
                  <div key={key}>
                    <dt className="text-[var(--muted-foreground)]">{t(key)}</dt>
                    <dd className="mt-0.5 font-medium">{value}</dd>
                  </div>
                );
              })}
            </dl>
            {detail.digitalPresence.seoNotes && (
              <p className="mt-3 text-xs text-[var(--muted-foreground)]">
                {detail.digitalPresence.seoNotes}
              </p>
            )}
            {Object.entries(detail.digitalPresence.social).length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2 text-xs">
                {Object.entries(detail.digitalPresence.social).map(([network, url]) => (
                  <li key={network}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-[var(--accent-text)] hover:underline"
                      dir="ltr"
                    >
                      {network}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {detail.techClaims.length > 0 && (
              <div className="mt-4">
                <h2 className="text-xs font-semibold">{t('competitors.techClaims')}</h2>
                <ul className="mt-1.5 space-y-1 text-xs text-[var(--muted-foreground)]">
                  {detail.techClaims.map((claim) => (
                    <li key={claim.id}>
                      {claim.claim}
                      {claim.sourceUrl && (
                        <a
                          href={claim.sourceUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="ms-1 text-[var(--accent-text)] hover:underline"
                        >
                          {t('competitors.source')}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        ))}

      {tab === 'evidence' &&
        (detail.evidence.length === 0 ? (
          <EmptyState
            icon={ExternalLink}
            title={t('competitors.noEvidenceTitle')}
            description={t('competitors.noEvidenceBody')}
            headingLevel={2}
          />
        ) : (
          <Card>
            <Table className="crm-cell-pad text-xs">
              <thead>
                <tr className="text-[var(--muted-foreground)]">
                  <th scope="col" className="text-start font-medium">{t('competitors.evidenceTitle')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.evidenceType')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.evidenceFetched')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {detail.evidence.map((row) => (
                  <tr key={row.id}>
                    <td >
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-[var(--accent-text)] hover:underline"
                      >
                        {row.title ?? row.url}
                      </a>
                    </td>
                    <td className="text-[var(--muted-foreground)]">
                      {competitorLabel('sourceType', row.sourceType, t)}
                    </td>
                    <td className="font-mono-tech">
                      {row.fetchedAt ? dateFmt.format(row.fetchedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        ))}

      {tab === 'findings' &&
        (detail.findings.length === 0 ? (
          <EmptyState
            icon={ExternalLink}
            title={t('competitors.noFindingsTitle')}
            description={t('competitors.noFindingsBody')}
            headingLevel={2}
          />
        ) : (
          <div className="crm-stack">
            {detail.findings.map((finding) => (
              <Card key={finding.id} className="p-4">
                <div className="crm-row" data-justify="between">
                  <h2 className="text-sm font-semibold">{finding.title}</h2>
                  <StatusText
                    tone={
                      finding.status === 'approved'
                        ? 'success'
                        : finding.status === 'rejected'
                          ? 'error'
                          : 'info'
                    }
                  >
                    {findingLabel(finding.status)}
                  </StatusText>
                </div>
                {finding.detail && (
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">{finding.detail}</p>
                )}
              </Card>
            ))}
          </div>
        ))}

      {tab === 'links' &&
        (detail.companyLinks.length === 0 ? (
          <EmptyState
            icon={ExternalLink}
            title={t('competitors.noLinksTitle')}
            description={t('competitors.noLinksBody')}
            headingLevel={2}
          />
        ) : (
          <Card>
            <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
              <h2 className="text-sm font-semibold">{t('competitors.builderCompanies')}</h2>
              <span className="text-xs text-[var(--muted-foreground)]">
                {t('competitors.builderCompaniesCount')}: {formatNumber(detail.companyLinks.length)}
              </span>
            </div>
            <Table className="crm-cell-pad text-xs">
              <thead>
                <tr className="text-[var(--muted-foreground)]">
                  <th scope="col" className="text-start font-medium">{t('competitors.linkCompany')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.builderStage')}</th>
                  <th scope="col" className="text-start font-medium">{t('competitors.linkRelationship')}</th>
                  <th scope="col" className="text-end font-medium">{t('competitors.columnActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {detail.companyLinks.map((link) => (
                  <tr key={link.id}>
                    <td className="font-medium">
                      <ClientName companyId={link.companyId} name={link.companyName} load={fetchCompanyCard} className="hover:text-[var(--accent-text)] hover:underline" />
                    </td>
                    <td className="text-[var(--muted-foreground)]">
                      {stages[link.companyId] ?? '—'}
                    </td>
                    <td className="text-[var(--muted-foreground)]">
                      {link.relationshipType === 'built_website'
                        ? t('competitors.builderLabel')
                        : link.relationshipType}
                    </td>
                    <td className="text-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t('competitors.builderRemove')}
                        title={t('competitors.builderRemove')}
                        onClick={async () => {
                          if (!user) return;
                          try {
                            await removeCompanyWebsiteBuilder(
                              user.uid,
                              link.id,
                              user.email ?? user.uid,
                            );
                            showToast(t('competitors.builderRemoved'), 'success');
                            setReload((n) => n + 1);
                          } catch (err) {
                            showToast(formatAppError(err, locale), 'error');
                          }
                        }}
                      >
                        {t('competitors.builderRemove')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        ))}

      {detail.pricingObservations.length > 0 && tab === 'services' && (
        <Card className="crm-panel">
          <h2 className="text-sm font-semibold">{t('competitors.pricingObservations')}</h2>
          <Table className="crm-cell-pad mt-2 text-xs">
            <thead>
              <tr className="text-[var(--muted-foreground)]">
                <th scope="col" className="text-start font-medium">{t('competitors.pricePackage')}</th>
                <th scope="col" className="text-start font-medium">{t('competitors.priceAmount')}</th>
                <th scope="col" className="text-start font-medium">{t('competitors.pricePeriod')}</th>
                <th scope="col" className="text-start font-medium">{t('competitors.priceSeen')}</th>
                <th scope="col" className="text-start font-medium">{t('competitors.priceStatus')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {detail.pricingObservations.map((row, index, rows) => (
                <tr key={row.id}>
                  <td >
                    {row.packageName ?? '—'}
                    {row.pricingModel && (
                      <div className="text-2xs text-[var(--muted-foreground)]">
                        {competitorLabel('pricing', row.pricingModel, t)}
                      </div>
                    )}
                  </td>
                  <td className="font-mono-tech whitespace-nowrap">
                    {row.amountMin != null ? (
                      <>
                        <span dir="ltr">
                          {`${row.amountMin}${
                            row.amountMax != null && row.amountMax !== row.amountMin
                              ? `–${row.amountMax}`
                              : ''
                          }`}
                        </span>{' '}
                        <span dir="ltr">{row.currency ?? ''}</span>
                      </>
                    ) : (
                      (row.rawText ?? '—')
                    )}
                  </td>
                  <td className="whitespace-nowrap text-[var(--muted-foreground)]">
                    {competitorLabel('billing', row.billingPeriod, t)}
                  </td>
                  <td className="whitespace-nowrap text-[var(--muted-foreground)]">
                    {row.observedAt ? dateFmt.format(row.observedAt) : '—'}
                  </td>
                  <td className="whitespace-nowrap text-[var(--muted-foreground)]">
                    {verifLabel(row.verificationStatus)}
                    {/* Newest first: an older price of the same package is history, and its page has moved on. */}
                    {(row.pageChanged || row.pageGone) &&
                      !rows.slice(0, index).some((newer) => newer.packageName === row.packageName && newer.sourceUrl === row.sourceUrl) && (
                        <StatusText tone="warning">
                          <Link href="/evidence">{t(row.pageChanged ? 'competitors.pageChanged' : 'competitors.pageGone')}</Link>
                        </StatusText>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      <CompetitorFormDialog
        open={editing}
        competitor={competitor}
        markets={marketIds}
        onClose={() => setEditing(false)}
        onSubmit={async (values, nextMarkets) => {
          if (!user) return;
          const { changes, previous } = competitorChanges(competitor, values);
          // A refused save leaves the dialog open with its reason and what was typed.
          if (Object.keys(changes).length) {
            await updateCompetitor(user.uid, competitor.id, changes, user.email ?? user.uid, previous);
          }
          const sameMarkets =
            nextMarkets.length === marketIds.length && nextMarkets.every((marketId) => marketIds.includes(marketId));
          if (!sameMarkets) await setCompetitorMarkets(competitor.id, nextMarkets);
          showToast(t('competitors.updatedToast'), 'success');
          setReload((n) => n + 1);
        }}
      />
      {pricing && user && (
        <PriceDialog
          ownerId={user.uid}
          competitorId={competitor.id}
          actorLabel={user.email ?? user.uid}
          onClose={() => setPricing(false)}
          onSaved={() => {
            showToast(t('competitors.priceSaved'), 'success');
            setTab('services');
            setReload((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
