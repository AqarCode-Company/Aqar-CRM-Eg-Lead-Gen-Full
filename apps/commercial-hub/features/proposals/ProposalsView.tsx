'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName, DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { callApi } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { DataPagination } from '@aqar/ui/data-workspace';
import { formatNumber } from '@aqar/ui/formatting';
import { Alert, Page } from '@aqar/ui/layout';
import { Button, EmptyState, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
import {
  DataCard,
  FilterCard,
  RecordItem,
  RecordList,
  SummaryCard,
  SummaryGrid,
  usePagedList,
} from '@aqar/ui/workspace';
import { ProposalClientLink } from './ProposalClientLink';
import { ProposalCollections } from './ProposalCollections';
import { PartnerSettlements } from './PartnerSettlements';
import { ProposalContract } from './ProposalContract';
import { RenewalRecommendations } from './ContractRenewals';
import { UpsellSuggestions } from './UpsellSuggestions';
import { RecurringRevenuePanel } from './ContractRecurring';
import { ProposalComposer } from './ProposalComposer';
import { ProposalOpportunityLink } from './ProposalOpportunityLink';
import { proposalClient, type Proposal, type ProposalClient, type ProposalCursor, type ProposalStatus } from './proposalService';

/**
 * The status label, keyed by the status union rather than by string.
 *
 * `noUncheckedIndexedAccess` is on, so a `Record<string, …>` lookup is `… | undefined` and printing
 * one would need a non-null assertion. Typing the keys as the union that actually exists makes the
 * lookup total: a status the API cannot return is a compile error, not a blank label.
 */
const STATUS_COPY: Record<ProposalStatus, { ar: string; en: string }> = {
  draft: { ar: 'مسودة', en: 'Draft' },
  issued: { ar: 'صادر', en: 'Issued' },
  accepted: { ar: 'مقبول', en: 'Accepted' },
  declined: { ar: 'مرفوض', en: 'Declined' },
  superseded: { ar: 'مستبدل', en: 'Superseded' },
};

const STATUS_TONE: Record<ProposalStatus, 'neutral' | 'info' | 'success' | 'error'> = {
  draft: 'neutral',
  issued: 'info',
  accepted: 'success',
  declined: 'error',
  superseded: 'neutral',
};

const STATUSES = Object.keys(STATUS_COPY) as ProposalStatus[];

/**
 * The proposals screen: what the workspace drafted and issued, and the way into the composer.
 *
 * The list is read from the workspace's proposals in PostgreSQL, not from the price list, so what it
 * shows is what was actually sent: a client name, a number once one was issued, and the total that
 * document carries.
 */
export function ProposalsView({
  client = proposalClient,
  startFor,
}: {
  client?: ProposalClient;
  /** A CRM client to start a proposal for. Left out, the page reads `?company=` from its address. */
  startFor?: string | null;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [composing, setComposing] = useState(false);
  const [forCompany, setForCompany] = useState<string | null>(null);
  const [suggestedAddonIds, setSuggestedAddonIds] = useState<string[] | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<ProposalCursor | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);

  // CRM links here with ?company=<id> to start a proposal from the client's confirmed pains. The
  // server checks the company belongs to the workspace; the address only says which one to read.
  useEffect(() => {
    const id = startFor ?? (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('company'));
    if (id) {
      setForCompany(id);
      setComposing(true);
    }
  }, [startFor]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  // A proposal's name elsewhere links here with ?proposal=<id>: the list opens searched to it.
  const [linked, setLinked] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window !== 'undefined') setLinked(new URLSearchParams(window.location.search).get('proposal'));
  }, []);
  useEffect(() => {
    if (!linked || !proposals) return;
    const found = proposals.find((proposal) => proposal.id === linked);
    if (found) { setSearch(found.reference ?? found.clientName); setLinked(null); return; }
    let cancelled = false;
    client.get(linked).then((proposal) => {
      if (cancelled) return;
      setProposals((previous) => [proposal, ...(previous ?? []).filter((p) => p.id !== proposal.id)]);
      setSearch(proposal.reference ?? proposal.clientName);
      setLinked(null);
    }).catch(() => { if (!cancelled) { setLoadError(true); setLinked(null); } });
    return () => { cancelled = true; };
  }, [client, linked, proposals]);

  const scope = useScope();
  const request = useRef(0);
  const queryKey = JSON.stringify([search, status, scope.market, scope.place]);
  const refresh = useCallback(() => {
    const current = ++request.current;
    setLoadError(false);
    setLoadMoreError(false);
    setLoadingMore(false);
    setHasMore(false);
    setNextCursor(null);
    setLoadedQueryKey(null);
    setProposals(null);
    client
      .list({ limit: 100, ...(search.trim() ? { search: search.trim() } : {}), ...(status ? { status } : {}), ...(scope.market ? { market: scope.market } : {}), ...(scope.place ? { place: scope.place } : {}) })
      .then((page) => {
        if (current !== request.current) return;
        setProposals(page.proposals);
        setHasMore(page.hasMore);
        setNextCursor(page.nextCursor);
        setLoadedQueryKey(queryKey);
      })
      .catch(() => { if (current === request.current) setLoadError(true); });
  }, [client, queryKey, scope.market, scope.place, search, status]);

  useEffect(() => {
    const timer = setTimeout(refresh, search ? 250 : 0);
    return () => { clearTimeout(timer); ++request.current; };
  }, [refresh, search]);

  const loadMore = useCallback(async () => {
    if (!hasMore || !nextCursor || loadingMore || loadedQueryKey !== queryKey) return;
    const current = request.current;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const page = await client.list({
        limit: 100,
        cursor: nextCursor,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(status ? { status } : {}),
        ...(scope.market ? { market: scope.market } : {}),
        ...(scope.place ? { place: scope.place } : {}),
      });
      if (current !== request.current) return;
      setProposals(previous => {
        const combined = new Map<string, Proposal>();
        for (const proposal of previous ?? []) combined.set(proposal.id, proposal);
        for (const proposal of page.proposals) combined.set(proposal.id, proposal);
        return [...combined.values()];
      });
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);
    } catch {
      if (current === request.current) setLoadMoreError(true);
    } finally {
      if (current === request.current) setLoadingMore(false);
    }
  }, [client, hasMore, loadingMore, loadedQueryKey, nextCursor, queryKey, scope.market, scope.place, search, status]);

  const act = async (action: () => Promise<Proposal>) => {
    setNotice(null);
    try {
      await action();
      refresh();
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      const message = code === 'collected_revision'
        ? ar ? 'العرض له سجل مالي. سجّل تغيير النطاق بشكل منفصل.' : 'This proposal has financial records. Record a separate scope change.'
        : code === 'partner_inactive'
          ? ar ? 'اتفاق الشريك متوقف. راجع الشريك قبل الإصدار.' : 'The partner is inactive. Review the agreement before issuing.'
          : ar ? 'الإجراء اترفض.' : 'The action was refused.';
      setNotice({ tone: 'error', text: message });
    }
  };

  const all = useMemo(() => proposals ?? [], [proposals]);
  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return all.filter(
      (proposal) =>
        (!status || proposal.status === status) &&
        (!needle || `${proposal.clientName} ${proposal.reference ?? ''}`.toLowerCase().includes(needle)),
    );
  }, [all, search, status]);
  const { rows, pagination } = usePagedList(shown, 15, `${search}|${status}`);

  if (composing) {
    return (
      <ProposalComposer
        client={client}
        companyId={forCompany}
        suggestedAddonIds={suggestedAddonIds}
        onBack={() => {
          setComposing(false);
          setForCompany(null);
          setSuggestedAddonIds(undefined);
        }}
        onSaved={() => {
          setComposing(false);
          setForCompany(null);
          setSuggestedAddonIds(undefined);
          setNotice({ tone: 'success', text: ar ? 'اتحفظت المسودة.' : 'The draft was saved.' });
          refresh();
        }}
      />
    );
  }

  const newProposal = (
    <Button
      size="sm"
      onClick={() => {
        setNotice(null);
        setComposing(true);
      }}
    >
      <Plus aria-hidden="true" />
      <span>{ar ? 'عرض جديد' : 'New proposal'}</span>
    </Button>
  );
  const label = (value: ProposalStatus) => STATUS_COPY[value][ar ? 'ar' : 'en'];

  return (
    <Page
      title={ar ? 'عروض الأسعار' : 'Proposals'}
      subtitle={
        ar
          ? 'العرض اللي بيتبعت للعميل: باقة وسعر وخصم برقم عرض صادر.'
          : 'The offer the client receives: a tier, a price and a discount, under an issued number.'
      }
      actions={newProposal}
    >
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <PartnerSettlements client={client} ar={ar} />
      <RenewalRecommendations client={client} ar={ar} />
      <RecurringRevenuePanel client={client} ar={ar} />

      {all.length > 0 && !status && (
        <SummaryGrid label={ar ? 'العروض حسب الحالة' : 'Proposals by status'}>
          {STATUSES.filter((value) => value !== 'superseded').map((value) => (
            <SummaryCard
              key={value}
              label={label(value)}
              value={all.filter((proposal) => proposal.status === value).length}
              pressed={status === value}
              onClick={() => setStatus((held) => (held === value ? '' : value))}
            />
          ))}
        </SummaryGrid>
      )}

      {(all.length > 0 || search || status) && (
        <FilterCard
          search={
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={ar ? 'ابحث باسم العميل أو رقم العرض' : 'Search by client or number'}
            />
          }
        >
          <Select value={status} onValueChange={setStatus} aria-label={ar ? 'الحالة' : 'Status'}>
            <option value="">{ar ? 'كل الحالات' : 'All statuses'}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </Select>
        </FilterCard>
      )}

      <DataCard
        description={
          all.some((proposal) => proposal.status === 'draft')
            ? ar
              ? 'الاعتماد الداخلي خطوة تأكيد قبل الإصدار بيعملها صاحب مساحة العمل نفسه، مش مراجعة من شخص تاني.'
              : 'Internal approval is the workspace owner’s own sign-off before issuing. It is not a second person’s review.'
            : undefined
        }
        loading={proposals === null}
        error={loadError ? (ar ? 'مش قادر أقرأ العروض.' : 'Proposals could not be read.') : null}
        onRetry={refresh}
        empty={
          all.length === 0 && (scope.market || scope.place) ? (
            <EmptyState
              icon={FileText}
              headingLevel={2}
              title={
                ar
                  ? 'مفيش عرض لعميل في السوق أو المكان ده.'
                  : 'No proposal for a client in this market or place.'
              }
              action={
                <Button variant="secondary" size="sm" onClick={() => setScope({ market: '', place: '' })}>
                  {ar ? 'عرض كل الأسواق والأماكن' : 'Show all markets and places'}
                </Button>
              }
            />
          ) : all.length === 0 ? (
            <EmptyState
              icon={FileText}
              headingLevel={2}
              title={ar ? 'مفيش عروض محفوظة لسه.' : 'No proposals saved yet.'}
              action={newProposal}
            />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={FileText}
              headingLevel={2}
              title={ar ? 'مفيش عرض مطابق للفلاتر دي.' : 'No proposal matches these filters.'}
            />
          ) : null
        }
      >
        <RecordList label={ar ? 'العروض' : 'Proposals'}>
          {rows.map((proposal) => (
            <RecordItem
              key={proposal.id}
              title={
                proposal.companyId ? (
                  <ClientName companyId={proposal.companyId} name={proposal.clientName} load={fetchCompanyCard} />
                ) : (
                  <bdi>{proposal.clientName}</bdi>
                )
              }
              detail={
                <>
                  <span className="font-mono-tech tabular-nums text-[var(--foreground)]">
                    <bdi>
                      {formatNumber(proposal.total)} {proposal.currency}
                    </bdi>
                  </span>
                  {proposal.reference && (
                    <>
                      {' '}
                      · <bdi className="font-mono-tech">{proposal.reference}</bdi>
                    </>
                  )}
                  {proposal.partnerAttribution && (
                    <span>
                      {' · '}{ar ? 'شريك الإحالة' : 'Referral partner'}: <bdi>{proposal.partnerAttribution.name}</bdi>
                      {' · '}{proposal.partnerAttribution.commissionBps / 100}%
                    </span>
                  )}
                  {proposal.decidedByClientName && (
                    <> · {ar ? `العميل: ${proposal.decidedByClientName}` : `Client: ${proposal.decidedByClientName}`}</>
                  )}
                </>
              }
              status={<StatusText tone={STATUS_TONE[proposal.status]}>{label(proposal.status)}</StatusText>}
              actions={
                <>
                  {proposal.companyId && <ProposalOpportunityLink proposal={proposal} ar={ar} onSaved={refresh} />}
                  {proposal.deliveryProjectId && <a href={`${DEFAULT_APP_URLS['delivery-success']}/projects?project=${encodeURIComponent(proposal.deliveryProjectId)}`}>
                    {ar ? 'افتح مشروع التسليم' : 'Open delivery project'}
                  </a>}
                  {proposal.status === 'draft' &&
                    (proposal.internalApprovedAt ? (
                      <Button size="sm" onClick={() => void act(() => client.issue(proposal.id))}>
                        {ar ? 'إصدار' : 'Issue'}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() =>
                          void act(
                            async () =>
                              (
                                await callApi<{ proposal: Proposal }>('commercial-proposal-save', {
                                  id: proposal.id,
                                  internalApproval: true,
                                })
                              ).proposal,
                          )
                        }
                      >
                        {ar ? 'اعتماد داخلي' : 'Approve internally'}
                      </Button>
                    ))}
                  {proposal.status === 'issued' && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void act(() => client.decide(proposal.id, 'accepted'))}
                      >
                        {ar ? 'قبول' : 'Accept'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void act(() =>
                            client.decide(proposal.id, 'declined', ar ? 'رفض من العميل' : 'Declined by the client'),
                          )
                        }
                      >
                        {ar ? 'رفض' : 'Decline'}
                      </Button>
                    </>
                  )}
                  {(proposal.status === 'issued' ||
                    proposal.status === 'accepted' ||
                    proposal.status === 'declined') && (
                    <Button size="sm" variant="outline" onClick={() => void act(() => client.revise(proposal.id))}>
                      {ar ? 'مراجعة' : 'Revise'}
                    </Button>
                  )}
                  {/* The document the client holds. A route, so it can be printed again next month from
                      the row rather than from today's price list. */}
                  {proposal.reference && proposal.status !== 'draft' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        window.open(`/proposals/${encodeURIComponent(proposal.id)}/print`, '_blank', 'noopener')
                      }
                    >
                      {ar ? 'النسخة الصادرة' : 'Issued copy'}
                    </Button>
                  )}
                </>
              }
            >
              {proposal.status === 'issued' && <ProposalClientLink proposal={proposal} client={client} />}
              {proposal.status === 'accepted' && proposal.companyId && <UpsellSuggestions proposalId={proposal.id} client={client} ar={ar}
                onStart={(companyId, addonId) => { setForCompany(companyId); setSuggestedAddonIds([addonId]); setComposing(true); }} />}
              <ProposalCollections proposal={proposal} client={client} ar={ar} />
              <ProposalContract proposal={proposal} client={client} ar={ar} />
            </RecordItem>
          ))}
        </RecordList>
      </DataCard>

      {shown.length > 0 && <DataPagination {...pagination} locale={ar ? 'ar' : 'en'} />}
      {hasMore && nextCursor && loadedQueryKey === queryKey && (
        <div className="crm-stack crm-stack--tight">
          {loadMoreError && <Alert tone="error">{ar ? 'تعذر تحميل عروض إضافية.' : 'More proposals could not be loaded.'}</Alert>}
          <Button variant="secondary" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore
              ? ar ? 'بيحمّل…' : 'Loading…'
              : ar ? 'حمّل عروض أقدم' : 'Load older proposals'}
          </Button>
        </div>
      )}
    </Page>
  );
}
