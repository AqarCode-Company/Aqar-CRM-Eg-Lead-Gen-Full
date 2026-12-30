'use client';
import { useEffect, useMemo, useState } from 'react';
import { Checkbox } from '@aqar/ui/choice';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { Alert, FormGrid, Grid, Page } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { useScope } from '@aqar/ui/shell/scope';
import { SectionCard, SplitLayout, SummaryLine } from '@aqar/ui/workspace';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { buildQuote, PricingError } from '../websites/pricing';
import { AddonRuleNotice } from '../websites/AddonRuleNotice';
import { pricingCatalogueUrl } from '../websites/pricingCatalogue';
import { CommercialCatalogPicker } from './CommercialCatalogPicker';
import { buildCatalogQuote } from './catalogQuote';
import type { NativeCommercialEntry } from '@aqar/contracts/commercial-catalog';
import { ProposalTemplates } from './ProposalTemplates';
import type { MarketPricing } from '../market-pricing/pricingService';
import { startFromPains, type PainStart } from './fromPains';
import { RequirementSuggestions } from './RequirementSuggestions';
import { PartnerAttribution } from './PartnerAttribution';
import { offersFor, packageOfferDiscount } from './packageOffer';
import type { ProposalClient } from './proposalService';

/** What the server says when a package or an offer no longer holds (BR-60), in words a seller acts on. */
const OFFER_REFUSALS: Record<string, { ar: string; en: string }> = {
  offer_not_running: { ar: 'العرض ده خلص أو لسه مابدأش. اختار عرض تاني أو من غير عرض.', en: 'That offer is not running today. Pick another or none.' },
  offer_used_up: { ar: 'العرض ده خد عدد العملاء بتاعه.', en: 'That offer has reached its number of clients.' },
  offer_not_for_package: { ar: 'العرض ده مش للباقة دي.', en: 'That offer is not for this package.' },
  below_package_floor: { ar: 'العرض ده بينزل الباقة تحت أرضيتها.', en: 'That offer takes the package below its floor.' },
  package_mismatch: { ar: 'الاختيارات مبقتش هي الباقة. رجّع إضافاتها أو شيل الباقة.', en: 'The choices are no longer the package. Put its add-ons back or remove it.' },
  offer_discount_mismatch: { ar: 'سعر الباقة أو العرض اتغير. افتح العرض من جديد.', en: 'The package or offer price changed. Open the composer again.' },
  validity_past_offer: { ar: 'مدة العرض أطول من آخر يوم في العرض.', en: 'The proposal would outlast the offer.' },
  bad_package: { ar: 'الباقة دي مبقتش متاحة.', en: 'That package is no longer offered.' },
  bad_offer: { ar: 'العرض ده مش موجود.', en: 'That offer does not exist.' },
};

/**
 * The screen the next proposal is composed on: the choices in the wide column, and the running
 * total with the templates and the catalogue beside them.
 *
 * It prices from the published catalogue and the save is the server's decision: a figure the price
 * list no longer publishes comes back as a refusal, not a saved row.
 */
export function ProposalComposer({
  client,
  companyId = null,
  suggestedAddonIds,
  onBack,
  onSaved,
}: {
  client: ProposalClient;
  /** A client from CRM: its name, and the services for the pains it confirmed, fill the first draft. */
  companyId?: string | null;
  suggestedAddonIds?: string[];
  onBack: () => void;
  onSaved: () => void;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [published, setPublished] = useState<{
    plans: WebsitePlan[];
    addons: WebsiteAddon[];
  } | null>(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [clientName, setClientName] = useState('');
  const [tierId, setTierId] = useState('start');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [catalogEntries, setCatalogEntries] = useState<NativeCommercialEntry[]>([]);
  const [extraPages, setExtraPages] = useState('0');
  const [discountKind, setDiscountKind] = useState<'none' | 'percent' | 'amount'>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [discountActor, setDiscountActor] = useState('');
  const scope = useScope();
  const [market, setMarket] = useState<MarketPricing | null>(null);
  const [packageId, setPackageId] = useState('');
  const [promotionId, setPromotionId] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [company, setCompany] = useState<{ name: string; pains: Parameters<typeof startFromPains>[0] } | null>(null);
  const [painStart, setPainStart] = useState<PainStart | null>(null);
  const [companyError, setCompanyError] = useState(false);

  useEffect(() => {
    setCompany(null);
    setCompanyError(false);
    if (!companyId || !client.forCompany) return;
    let live = true;
    client.forCompany(companyId).then(
      (next) => {
        if (!live) return;
        setCompany(next);
        setClientName((held) => held || next.name);
      },
      () => {
        if (live) setCompanyError(true);
      },
    );
    return () => {
      live = false;
    };
  }, [companyId, client]);

  // The draft is filled once, when both the client's pains and the price list are in; after that the
  // choices are the seller's.
  useEffect(() => {
    if (!company || !published || painStart) return;
    const start = startFromPains(company.pains, published);
    setPainStart(start);
    if (start.tierId) setTierId(start.tierId);
    else if (start.planChoices.length > 1) setTierId('');
    const selected = suggestedAddonIds ?? start.addonIds;
    setAddonIds(selected.filter(id => published.addons.some(addon => addon.id === id && addon.priceEgp !== null)));
  }, [company, published, painStart, suggestedAddonIds]);

  // The market in the top bar names its packages and running offers. Without a market, or a client
  // that can read them, the composer is the plain price list it always was.
  useEffect(() => {
    setMarket(null);
    setPackageId('');
    setPromotionId('');
    if (!scope.market || !client.market) return;
    let live = true;
    client
      .market(scope.market)
      .then((next) => {
        if (live) setMarket(next);
      })
      .catch(() => {
        if (live) setMarket(null);
      });
    return () => {
      live = false;
    };
  }, [scope.market, client]);

  const packages = useMemo(() => (market?.packages ?? []).filter((entry) => entry.isActive), [market]);
  const chosenPackage = packages.find((entry) => entry.id === packageId) ?? null;
  const offers = useMemo(() => offersFor(market?.promotions ?? [], chosenPackage), [market, chosenPackage]);
  const chosenOffer = offers.find((entry) => entry.id === promotionId) ?? null;
  const deal = useMemo(() => {
    if (!published || catalogEntries.length) return null;
    const plan = published.plans.find((entry) => entry.id === tierId);
    return packageOfferDiscount({
      pkg: chosenPackage,
      promotion: chosenOffer,
      tierPrice: plan?.priceEgp ?? 0,
      addonPrices: new Map(published.addons.map((addon) => [addon.id, addon.priceEgp])),
      ar,
    });
  }, [published, catalogEntries, tierId, chosenPackage, chosenOffer, ar]);

  const choosePackage = (id: string) => {
    setPackageId(id);
    const next = packages.find((entry) => entry.id === id);
    if (next) {
      if (next.planId) setTierId(next.planId);
      setAddonIds((previous) => (next.planId ? [...next.addonIds] : [...new Set([...previous, ...next.addonIds])]));
    }
    if (promotionId && !offersFor(market?.promotions ?? [], next ?? null).some((offer) => offer.id === promotionId)) {
      setPromotionId('');
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch(pricingCatalogueUrl(), {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Pricing unavailable');
        const payload = await response.json();
        if (!Array.isArray(payload.plans) || !Array.isArray(payload.addons)) throw new Error('Pricing unavailable');
        if (!controller.signal.aborted) setPublished({ plans: payload.plans, addons: payload.addons });
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogueError(true);
      });
    return () => controller.abort();
  }, []);

  const quote = useMemo(() => {
    if (!published && !catalogEntries.length)
      return {
        value: null as ReturnType<typeof buildQuote> | null,
        error: null as string | null,
      };
    try {
      const discount: Parameters<typeof buildQuote>[0]['discount'] = deal
        ? deal.amount > 0 ? { kind: 'amount', value: deal.amount, reason: deal.reason, actor: ar ? 'باقة السوق' : 'Market package' } : null
        : discountKind === 'none' ? null
          : { kind: discountKind, value: Number(discountValue) || 0, reason: discountReason, actor: discountActor };
      return {
        value: catalogEntries.length ? buildCatalogQuote(catalogEntries, ar ? 'ar' : 'en', discount ?? null) : buildQuote({
          tierId,
          addonIds,
          published: published ?? undefined,
          extraPages: Number(extraPages) || 0,
          // A package or an offer sets the discount itself, to the figure the server will accept.
          discount,
          validityDays: deal?.maxValidityDays ? Math.min(14, deal.maxValidityDays) : undefined,
        }),
        error: null,
      };
    } catch (error) {
      return {
        value: null,
        error:
          error instanceof PricingError && error.code === 'addon_rule'
            ? ar ? 'الإضافات المختارة فيها اعتماد ناقص أو تعارض. راجع الاختيارات.' : 'The selected add-ons have a missing requirement or conflict.'
            : error instanceof PricingError
            ? ar
              ? 'الخصم أو الباقة غير مكتملة: راجع القيمة والسبب والاسم.'
              : 'The quote is incomplete: check the discount value, reason and name.'
            : ar
              ? 'مش قادر أحسب العرض.'
              : 'The quote could not be built.',
      };
    }
  }, [published, catalogEntries, tierId, addonIds, extraPages, discountKind, discountValue, discountReason, discountActor, deal, ar]);

  const save = async () => {
    if (!quote.value) return;
    setSaving(true);
    setNotice(null);
    try {
      await client.save({
        clientName,
        tierId,
        catalogEntryIds: catalogEntries.map(entry => entry.id),
        addonIds,
        extraPages: catalogEntries.length ? 0 : Number(extraPages) || 0,
        language: ar ? 'ar' : 'en',
        quote: quote.value,
        ...(companyId ? { companyId } : {}),
        packageId: chosenPackage?.id ?? null,
        promotionId: chosenOffer?.id ?? null,
        ...(partnerId ? { partnerId } : {}),
      });
      onSaved();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      setNotice(
        (typeof code === 'string' && OFFER_REFUSALS[code]?.[ar ? 'ar' : 'en']) ||
          (ar ? 'الحفظ اترفض. راجع الأسعار أو الخصم.' : 'The save was refused. Check the prices or the discount.'),
      );
      setSaving(false);
    }
  };

  return (
    <Page
      title={ar ? 'عرض جديد' : 'New proposal'}
      subtitle={
        ar
          ? 'اختار الباقة والإضافات، والسعر بيتحسب من القايمة المنشورة.'
          : 'Choose the tier and the add-ons; the price comes from the published list.'
      }
      back={{ label: ar ? 'كل العروض' : 'All proposals', onClick: onBack }}
    >
      {catalogueError && (
        <Alert tone="error">{ar ? 'الأسعار المنشورة مش متاحة دلوقتي.' : 'Published prices are unavailable.'}</Alert>
      )}
      {notice && <Alert tone="warning">{notice}</Alert>}
      {companyError && (
        <Alert tone="warning">
          {ar ? 'مش قادر أقرا العميل ومشاكله، فالعرض فاضي.' : 'The client and its pains could not be read, so the draft is empty.'}
        </Alert>
      )}
      {painStart && (
        <Alert tone="info">
          {painStart.from.length > 0
            ? ar
              ? `اتعبّى من مشاكل أكدها العميل: ${painStart.from.join('، ')}.`
              : `Filled from pains the client confirmed: ${painStart.from.join(', ')}.`
            : ar
              ? 'العميل لسه ماأكدش أي مشكلة، فاختار الخدمات بنفسك أو سجّل إجابته في CRM الأول.'
              : 'The client has not confirmed a pain yet: choose the services, or record its answers in CRM first.'}
          {painStart.unpriced.length > 0 &&
            (ar
              ? ` ومن غير سعر منشور: ${painStart.unpriced.join('، ')}.`
              : ` No published price for: ${painStart.unpriced.join(', ')}.`)}
          {painStart.planChoices.length > 1 && (
            ar
              ? ' المشاكل المؤكدة مرتبطة بباقات مختلفة. اختار الباقة المناسبة بعد مراجعة خصائصها.'
              : ' Confirmed needs point to different plans. Review their features and choose a suitable plan.'
          )}
        </Alert>
      )}
      {companyId && client.coverageForCompany && published && !catalogEntries.length && (
        <RequirementSuggestions companyId={companyId} load={client.coverageForCompany} published={published}
          onApply={(plans, addons) => {
            if (plans.length === 1) setTierId(plans[0] ?? '');
            else if (plans.length > 1) setTierId('');
            setAddonIds(addons);
            setPackageId('');
            setPromotionId('');
          }} />
      )}
      <SplitLayout
        main={
          <>
            {client.partners && client.savePartner && (
              <PartnerAttribution client={client} value={partnerId} onChange={setPartnerId} ar={ar} />
            )}
            {packages.length > 0 && !catalogEntries.length && (
              <SectionCard title={ar ? 'باقة السوق والعرض' : 'Market package and offer'}>
                <FormGrid>
                  <FormField label={ar ? 'باقة السوق' : 'Market package'}>
                    <Select value={packageId} onValueChange={choosePackage}>
                      <option value="">{ar ? 'من غير باقة' : 'No package'}</option>
                      {packages.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {`${ar ? entry.nameAr : entry.nameEn} · ${formatNumber(entry.priceEgp)}`}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label={ar ? 'العرض الساري' : 'Running offer'}>
                    <Select value={promotionId} onValueChange={setPromotionId} disabled={offers.length === 0}>
                      <option value="">
                        {offers.length === 0
                          ? ar
                            ? 'مفيش عرض ساري'
                            : 'No running offer'
                          : ar
                            ? 'من غير عرض'
                            : 'No offer'}
                      </option>
                      {offers.map((offer) => (
                        <option key={offer.id} value={offer.id}>
                          {`${offer.nameAr} · ${offer.kind === 'percent' ? `${offer.value}%` : formatNumber(offer.value)}`}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </FormGrid>
                {chosenOffer && chosenOffer.conditionsAr.length > 0 && (
                  <Alert tone="info">{chosenOffer.conditionsAr.join(' · ')}</Alert>
                )}
              </SectionCard>
            )}

            <SectionCard title={ar ? 'العميل والباقة' : 'Client and tier'}>
              <FormField label={ar ? 'اسم العميل' : 'Client name'} required>
                <Input value={clientName} onChange={(event) => setClientName(event.target.value)} />
              </FormField>
              {catalogEntries.length ? <>
                {catalogEntries.map(entry => <div key={entry.id} className="crm-row" data-justify="between">
                  <span>{ar ? entry.nameAr : entry.nameEn}</span>
                  <Button size="sm" variant="secondary" onClick={() => {
                    const remaining = catalogEntries.filter(item => item.id !== entry.id);
                    setCatalogEntries(remaining);
                    setTierId(remaining[0] ? `catalog:${remaining[0].id}` : 'start');
                  }}>{ar ? 'إزالة' : 'Remove'}</Button>
                </div>)}
              </> : <FormGrid>
                <FormField label={ar ? 'الباقة' : 'Tier'}>
                  <Select
                    value={tierId}
                    onValueChange={(next) => {
                      setCatalogEntries([]);
                      setTierId(next);
                      if (tierId) setAddonIds([]);
                      setPackageId('');
                    }}
                  >
                    {!tierId && <option value="">{ar ? 'اختار الباقة' : 'Choose a plan'}</option>}
                    {(published?.plans ?? []).map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {ar ? plan.nameAr : plan.nameEn}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={ar ? 'صفحات زيادة' : 'Extra pages'}>
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={extraPages}
                    onChange={(event) => setExtraPages(event.target.value)}
                  />
                </FormField>
              </FormGrid>}
            </SectionCard>

            {!catalogEntries.length && <SectionCard title={ar ? 'إضافات' : 'Add-ons'} count={addonIds.length || undefined}>
              <Grid columns={2} density="compact">
                {(published?.addons ?? []).map((addon) => (
                  <Checkbox
                    key={addon.id}
                    checked={addonIds.includes(addon.id)}
                    disabled={addon.priceEgp === null}
                    onChange={(event) => {
                      // Taking out a part of the package means it is no longer that package.
                      if (!event.target.checked && chosenPackage?.addonIds.includes(addon.id)) setPackageId('');
                      setAddonIds((previous) =>
                        event.target.checked ? [...previous, addon.id] : previous.filter((id) => id !== addon.id),
                      );
                    }}
                    label={ar ? addon.nameAr : addon.nameEn}
                  />
                ))}
              </Grid>
              <AddonRuleNotice selected={addonIds} catalog={published?.addons ?? []} />
            </SectionCard>}

            <SectionCard title={ar ? 'الخصم' : 'Discount'}>
              {deal && (
                <Alert tone="info">
                  {ar
                    ? 'الخصم هنا جاي من الباقة والعرض، فمفيش خصم يدوي فوقه.'
                    : 'The discount comes from the package and the offer, so no manual discount goes on top.'}
                </Alert>
              )}
              {!deal && (
                <FormGrid>
                  <FormField label={ar ? 'نوع الخصم' : 'Discount kind'}>
                    <Select
                      value={discountKind}
                      onValueChange={(next) => setDiscountKind(next as 'none' | 'percent' | 'amount')}
                    >
                      <option value="none">{ar ? 'بدون خصم' : 'No discount'}</option>
                      <option value="percent">{ar ? 'نسبة %' : 'Percent'}</option>
                      <option value="amount">{ar ? 'مبلغ' : 'Amount'}</option>
                    </Select>
                  </FormField>
                  {discountKind !== 'none' && (
                    <>
                      <FormField label={ar ? 'قيمة الخصم' : 'Discount value'}>
                        <Input
                          type="number"
                          min={0}
                          value={discountValue}
                          onChange={(event) => setDiscountValue(event.target.value)}
                        />
                      </FormField>
                      <FormField label={ar ? 'سبب الخصم' : 'Discount reason'}>
                        <Input value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} />
                      </FormField>
                      <FormField label={ar ? 'مين وافق' : 'Given by'}>
                        <Input value={discountActor} onChange={(event) => setDiscountActor(event.target.value)} />
                      </FormField>
                    </>
                  )}
                </FormGrid>
              )}
            </SectionCard>
          </>
        }
        aside={
          <>
            <SectionCard title={ar ? 'ملخص العرض' : 'Summary'}>
              {quote.error && <Alert tone="error">{quote.error}</Alert>}
              {quote.value && (
                <>
                  <SummaryLine
                    label={ar ? 'قبل الخصم' : 'Before discount'}
                    value={`${formatNumber(quote.value.subtotal)} ${quote.value.currency}`}
                  />
                  {quote.value.discount && (
                    <SummaryLine
                      label={ar ? 'الخصم' : 'Discount'}
                      value={`− ${formatNumber(quote.value.discount.amount)} ${quote.value.currency}`}
                    />
                  )}
                  {deal && quote.value.discount && <SummaryLine label={ar ? 'جاي من' : 'From'} value={deal.reason} />}
                  <SummaryLine
                    total
                    label={ar ? 'الإجمالي' : 'Total'}
                    value={`${formatNumber(quote.value.total)} ${quote.value.currency}`}
                  />
                  {quote.value.monthlyTotal !== undefined && quote.value.monthlyTotal > 0 && <SummaryLine
                    label={ar ? 'الإجمالي الشهري' : 'Monthly total'} value={`${formatNumber(quote.value.monthlyTotal)} ${quote.value.currency}`} />}
                  {quote.value.yearlyTotal !== undefined && quote.value.yearlyTotal > 0 && <SummaryLine
                    label={ar ? 'الإجمالي السنوي' : 'Yearly total'} value={`${formatNumber(quote.value.yearlyTotal)} ${quote.value.currency}`} />}
                </>
              )}
              <Button
                onClick={() => void save()}
                loading={saving}
                disabled={!quote.value || saving || !clientName.trim()}
              >
                {ar ? 'احفظ المسودة' : 'Save draft'}
              </Button>
            </SectionCard>

            {!catalogEntries.length && <ProposalTemplates
              client={client}
              current={{
                tierId,
                addonIds,
                extraPages: Number(extraPages) || 0,
                language: ar ? 'ar' : 'en',
              }}
              onUse={(template) => {
                // An item that has left the price list cannot be sold, so it is dropped and named as gone.
                const sold = template.addonIds.filter((id) =>
                  published?.addons.some((addon) => addon.id === id && addon.priceEgp !== null),
                );
                setTierId(template.tierId);
                setAddonIds(sold);
                setExtraPages(String(template.extraPages));
                setNotice(
                  sold.length < template.addonIds.length
                    ? ar
                      ? 'فيه إضافة في القالب مبقتش في قايمة الأسعار، فاتشالت.'
                      : 'An add-on in the template is no longer on the price list, so it was left out.'
                    : null,
                );
              }}
            />}

            {(
              <CommercialCatalogPicker
                plans={published?.plans ?? []}
                addons={published?.addons ?? []}
                onPick={(kind, id) => {
                  if (catalogEntries.length) { setCatalogEntries([]); setTierId('start'); }
                  if (kind === 'package') {
                    setTierId(id);
                    setAddonIds([]);
                  } else setAddonIds((previous) => (previous.includes(id) ? previous : [...previous, id]));
                }}
                onPickCatalog={entry => {
                  const next = catalogEntries.some(item => item.id === entry.id) ? catalogEntries : [...catalogEntries, entry];
                  setCatalogEntries(next);
                  setTierId(`catalog:${next[0]!.id}`);
                  setAddonIds([]); setExtraPages('0'); setPackageId(''); setPromotionId('');
                }}
              />
            )}
          </>
        }
      />
    </Page>
  );
}
