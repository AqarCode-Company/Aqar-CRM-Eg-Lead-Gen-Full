'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, Select, StatusText } from '@aqar/ui/primitives';
import { Checkbox } from '@aqar/ui/choice';
import { callApi } from '@aqar/api-client';
import { CommercialCatalogPicker } from './CommercialCatalogPicker';
import { ProposalClientLink } from './ProposalClientLink';
import { ProposalTemplates } from './ProposalTemplates';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { PageHeader } from '@aqar/ui/layout';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { buildQuote, PricingError } from '../websites/pricing';
import { pricingCatalogueUrl } from '../websites/pricingCatalogue';
import { proposalClient, type Proposal, type ProposalClient, type ProposalStatus } from './proposalService';

/**
 * The proposals screen: what has been issued, and the composer that issues the next one.
 *
 * The list is read from the workspace's proposals in PostgreSQL, not from the price list, so what it
 * shows is what was actually sent: a client name, a number once one was issued, and the total that
 * document carries. The composer prices from the published catalogue and the save is the server's
 * decision - a figure the price list no longer publishes comes back as a refusal, not a saved row.
 */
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

export function ProposalsView({ client = proposalClient }: { client?: ProposalClient }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [published, setPublished] = useState<{ plans: WebsitePlan[]; addons: WebsiteAddon[] } | null>(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [clientName, setClientName] = useState('');
  const [tierId, setTierId] = useState('start');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [extraPages, setExtraPages] = useState('0');
  const [discountKind, setDiscountKind] = useState<'none' | 'percent' | 'amount'>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [discountActor, setDiscountActor] = useState('');

  const refresh = useCallback(() => {
    setLoadError(false);
    client.list().then((page) => setProposals(page.proposals)).catch(() => setLoadError(true));
  }, [client]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(pricingCatalogueUrl(), { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Pricing unavailable');
        const payload = await response.json();
        if (!Array.isArray(payload.plans) || !Array.isArray(payload.addons)) throw new Error('Pricing unavailable');
        if (!controller.signal.aborted) setPublished({ plans: payload.plans, addons: payload.addons });
      })
      .catch(() => { if (!controller.signal.aborted) setCatalogueError(true); });
    return () => controller.abort();
  }, []);

  const quote = useMemo(() => {
    if (!published) return { value: null as ReturnType<typeof buildQuote> | null, error: null as string | null };
    try {
      return {
        value: buildQuote({
          tierId,
          addonIds,
          published,
          extraPages: Number(extraPages) || 0,
          discount: discountKind === 'none'
            ? null
            : { kind: discountKind, value: Number(discountValue) || 0, reason: discountReason, actor: discountActor },
        }),
        error: null,
      };
    } catch (error) {
      return {
        value: null,
        error: error instanceof PricingError
          ? (ar ? 'الخصم أو الباقة غير مكتملة: راجع القيمة والسبب والاسم.' : 'The quote is incomplete: check the discount value, reason and name.')
          : (ar ? 'مش قادر أحسب العرض.' : 'The quote could not be built.'),
      };
    }
  }, [published, tierId, addonIds, extraPages, discountKind, discountValue, discountReason, discountActor, ar]);

  const save = async () => {
    if (!quote.value) return;
    setSaving(true);
    setNotice(null);
    try {
      await client.save({
        clientName,
        tierId,
        addonIds,
        extraPages: Number(extraPages) || 0,
        language: ar ? 'ar' : 'en',
        quote: quote.value,
      });
      setClientName('');
      setAddonIds([]);
      setExtraPages('0');
      setDiscountKind('none');
      setDiscountValue('');
      setDiscountReason('');
      setDiscountActor('');
      refresh();
      setNotice(ar ? 'اتحفظت المسودة.' : 'The draft was saved.');
    } catch {
      setNotice(ar ? 'الحفظ اترفض. راجع الأسعار أو الخصم.' : 'The save was refused. Check the prices or the discount.');
    } finally {
      setSaving(false);
    }
  };

  const act = async (action: () => Promise<Proposal>) => {
    setNotice(null);
    try {
      await action();
      refresh();
    } catch {
      setNotice(ar ? 'الإجراء اترفض.' : 'The action was refused.');
    }
  };

  return (
    <div className="section-stack">
      <PageHeader title={ar ? 'عروض الأسعار' : 'Proposals'} description={ar
        ? 'العرض اللي بيتبعت للعميل: باقة وسعر وخصم برقم عرض صادر.'
        : 'The offer the client receives: a tier, a price and a discount, under an issued number.'} />

      {published && <CommercialCatalogPicker plans={published.plans} addons={published.addons} onPick={(kind, id) => {
        if (kind === 'package') { setTierId(id); setAddonIds([]); }
        else setAddonIds((previous) => previous.includes(id) ? previous : [...previous, id]);
      }} />}
      <ProposalTemplates
        client={client}
        current={{ tierId, addonIds, extraPages: Number(extraPages) || 0, language: ar ? 'ar' : 'en' }}
        onUse={(template) => {
          // An item that has left the price list cannot be sold, so it is dropped and named as gone.
          const sold = template.addonIds.filter((id) => published?.addons.some((addon) => addon.id === id && addon.priceEgp !== null));
          setTierId(template.tierId);
          setAddonIds(sold);
          setExtraPages(String(template.extraPages));
          setNotice(sold.length < template.addonIds.length
            ? (ar ? 'فيه إضافة في القالب مبقتش في قايمة الأسعار، فاتشالت.' : 'An add-on in the template is no longer on the price list, so it was left out.')
            : null);
        }}
      />
      <Card className="card-anatomy">
        <CardHeader><CardTitle>{ar ? 'عرض جديد' : 'New proposal'}</CardTitle></CardHeader>
        <CardContent className="card-rows">
          {catalogueError && <StatusText tone="error">{ar ? 'الأسعار المنشورة مش متاحة دلوقتي.' : 'Published prices are unavailable.'}</StatusText>}
          <div className="crm-form-rows">
            <FormField label={ar ? 'اسم العميل' : 'Client name'}>
              <Input value={clientName} onChange={(event) => setClientName(event.target.value)} />
            </FormField>
            <FormField label={ar ? 'الباقة' : 'Tier'}>
              <Select value={tierId} onValueChange={(next) => { setTierId(next); setAddonIds([]); }}>
                {(published?.plans ?? []).map((plan) => (
                  <option key={plan.id} value={plan.id}>{ar ? plan.nameAr : plan.nameEn}</option>
                ))}
              </Select>
            </FormField>
            <FormField label={ar ? 'صفحات زيادة' : 'Extra pages'}>
              <Input className="crm-control-compact" type="number" min={0} max={60} value={extraPages} onChange={(event) => setExtraPages(event.target.value)} />
            </FormField>
          </div>
          <div className="crm-stack" data-space="loose">
            <div className="text-xs font-medium text-[var(--muted-foreground)]">{ar ? 'إضافات' : 'Add-ons'}</div>
            <div className="crm-grid-2">
              {(published?.addons ?? []).map((addon) => (
                <Checkbox
                  key={addon.id}
                  checked={addonIds.includes(addon.id)}
                  disabled={addon.priceEgp === null}
                  onChange={(event) => setAddonIds((previous) => event.target.checked
                    ? [...previous, addon.id]
                    : previous.filter((id) => id !== addon.id))}
                  label={ar ? addon.nameAr : addon.nameEn}
                />
              ))}
            </div>
          </div>
          <div className="crm-form-rows">
            <FormField label={ar ? 'نوع الخصم' : 'Discount kind'}>
              <Select value={discountKind} onValueChange={(next) => setDiscountKind(next as 'none' | 'percent' | 'amount')}>
                <option value="none">{ar ? 'بدون خصم' : 'No discount'}</option>
                <option value="percent">{ar ? 'نسبة %' : 'Percent'}</option>
                <option value="amount">{ar ? 'مبلغ' : 'Amount'}</option>
              </Select>
            </FormField>
            {discountKind !== 'none' && (
              <>
                <FormField label={ar ? 'قيمة الخصم' : 'Discount value'}>
                  <Input type="number" min={0} value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} />
                </FormField>
                <FormField label={ar ? 'سبب الخصم' : 'Discount reason'}>
                  <Input value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} />
                </FormField>
                <FormField label={ar ? 'مين وافق' : 'Given by'}>
                  <Input value={discountActor} onChange={(event) => setDiscountActor(event.target.value)} />
                </FormField>
              </>
            )}
          </div>
          {quote.error && <StatusText tone="error">{quote.error}</StatusText>}
          {quote.value && (
            <div className="flex items-center justify-between gap-[var(--space-3)] text-base font-semibold">
              <span>{ar ? 'الإجمالي' : 'Total'}</span>
              <span className="font-mono-tech tabular-nums text-[var(--accent-text)]">{formatNumber(quote.value.total)} {quote.value.currency}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <Button onClick={save} disabled={!quote.value || saving || !clientName.trim()}>
              {saving ? (ar ? 'بيتحفظ…' : 'Saving…') : (ar ? 'احفظ المسودة' : 'Save draft')}
            </Button>
            {notice && <StatusText tone={notice.includes('اتحفظت') || notice.includes('saved') ? 'success' : 'error'}>{notice}</StatusText>}
          </div>
        </CardContent>
      </Card>

      <Card className="card-anatomy">
        <CardHeader><CardTitle>{ar ? 'العروض' : 'Proposals'}</CardTitle></CardHeader>
        <CardContent className="card-rows">
          {proposals?.some((proposal) => proposal.status === 'draft') && <p className="text-sm text-[var(--muted-foreground)]">{ar
            ? 'الاعتماد الداخلي خطوة تأكيد قبل الإصدار بيعملها صاحب مساحة العمل نفسه، مش مراجعة من شخص تاني.'
            : 'Internal approval is the workspace owner’s own sign-off before issuing. It is not a second person’s review.'}</p>}
          {loadError ? <StatusText tone="error">{ar ? 'مش قادر أقرأ العروض.' : 'Proposals could not be read.'}</StatusText>
            : proposals === null ? <p className="text-sm text-[var(--muted-foreground)]">{ar ? 'جاري التحميل' : 'Loading'}</p>
            : proposals.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">{ar ? 'مفيش عروض محفوظة لسه.' : 'No proposals saved yet.'}</p>
            : proposals.map((proposal) => (
              <div key={proposal.id} className="crm-stack border-b border-[var(--border)] pb-[var(--space-2)]">
                <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
                  <div className="text-sm">
                    <span className="font-medium">{proposal.clientName}</span>
                    <span className="text-[var(--muted-foreground)]"> · {STATUS_COPY[proposal.status][ar ? 'ar' : 'en']}</span>
                    {proposal.decidedByClientName && <span className="text-[var(--muted-foreground)]"> · {ar ? `العميل: ${proposal.decidedByClientName}` : `Client: ${proposal.decidedByClientName}`}</span>}
                    {proposal.reference && <span className="font-mono-tech" dir="ltr"> · {proposal.reference}</span>}
                    <span className="font-mono-tech tabular-nums"> · {formatNumber(proposal.total)} {proposal.currency}</span>
                  </div>
                  <div className="flex flex-wrap gap-[var(--space-2)]">
                    {proposal.status === 'draft' && (proposal.internalApprovedAt
                      ? <Button size="sm" onClick={() => act(() => client.issue(proposal.id))}>{ar ? 'إصدار' : 'Issue'}</Button>
                      : <Button size="sm" onClick={() => act(async () => (await callApi<{ proposal: Proposal }>('commercial-proposal-save', { id: proposal.id, internalApproval: true })).proposal)}>{ar ? 'اعتماد داخلي' : 'Approve internally'}</Button>
                    )}
                    {proposal.status === 'issued' && (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => act(() => client.decide(proposal.id, 'accepted'))}>{ar ? 'قبول' : 'Accept'}</Button>
                        <Button size="sm" variant="outline" onClick={() => act(() => client.decide(proposal.id, 'declined', ar ? 'رفض من العميل' : 'Declined by the client'))}>{ar ? 'رفض' : 'Decline'}</Button>
                      </>
                    )}
                    {(proposal.status === 'issued' || proposal.status === 'accepted' || proposal.status === 'declined') && (
                      <Button size="sm" variant="outline" onClick={() => act(() => client.revise(proposal.id))}>{ar ? 'مراجعة' : 'Revise'}</Button>
                    )}
                    {/* The document the client holds: a link, not a button, because it is a route
                        that can be sent, bookmarked and printed again next month. */}
                    {/* The document the client holds. A route, so it can be printed again next
                        month from the row rather than from today's price list. */}
                    {proposal.reference && proposal.status !== 'draft' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => window.open(`/proposals/${encodeURIComponent(proposal.id)}/print`, '_blank', 'noopener')}
                      >
                        {ar ? 'النسخة الصادرة' : 'Issued copy'}
                      </Button>
                    )}
                  </div>
                </div>
                {proposal.status === 'issued' && <ProposalClientLink proposal={proposal} client={client} />}
              </div>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
