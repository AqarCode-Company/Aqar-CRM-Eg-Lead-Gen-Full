import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, FormField, Input, Select, StatusText } from '@aqar/ui/primitives';
import { Checkbox } from '@aqar/ui/choice';
import { FormGrid, Grid } from '@aqar/ui/layout';
import { SectionCard, SplitLayout, SummaryLine } from '@aqar/ui/workspace';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { lineLabel } from './proposal';
import { formatNumber } from '@aqar/ui/formatting';
import {
  PricingError,
  bareAddonId,
  buildQuote,
  promoEligible,
  promos,
  tierFloor,
  type PricingErrorCode,
  type Promo,
  MAX_EXTRA_PAGES,
} from './pricing';
import { pricingCatalogueUrl } from './pricingCatalogue';
import { ProposalSheet } from './ProposalSheet';
import { AddonRuleNotice } from './AddonRuleNotice';
import { snapshotFromQuote } from './proposalSnapshot';
import { PRESETS, type QuotePreset } from './presets';
import { KIT, addonPriceRange, addonUnitSuffix } from './websitesData';
import { useWorkspaceTimezone } from '../workspace/useWorkspaceTimezone';

/**
 * A quote, built from the price list and nothing else.
 *
 * Every number on this screen comes back from buildQuote. The view chooses what to include; it never adds,
 * subtracts or rounds anything itself, so the quote cannot disagree with the tier and add-on prices, and a
 * discount cannot quietly change what a line costs.
 */
const ERROR_KEY: Record<PricingErrorCode, string> = {
  unknown_tier: 'websites.quote.error.unknown_tier',
  unknown_addon: 'websites.quote.error.unknown_addon',
  unpriced_addon: 'websites.quote.error.unpriced_addon',
  discount_needs_attribution: 'websites.quote.error.discount_needs_attribution',
  discount_not_positive: 'websites.quote.error.discount_not_positive',
  discount_percent_over_100: 'websites.quote.error.discount_percent_over_100',
  discount_fixed_over_subtotal: 'websites.quote.error.discount_fixed_over_subtotal',
  discount_below_floor: 'websites.quote.error.discount_below_floor',
  discount_over_published_max: 'websites.quote.error.discount_over_published_max',
  too_many_pages: 'websites.quote.error.too_many_pages',
  addon_rule: 'websites.quote.error.addon_rule',
};

/**
 * Why a promotion cannot be applied, in the language the screen is in.
 *
 * The price list states which add-ons a promotion needs. Naming them turns a refusal into something
 * the person quoting can act on, and it keeps the rule where it belongs: in the published data, not
 * in a sentence this file invented.
 */
function promoRequirement(promo: Promo, locale: 'ar' | 'en', addons: readonly WebsiteAddon[]): string {
  const required = promo.requiresAnyAddon ?? [];
  // The price list names its add-ons bare and the catalogue carries them prefixed, so the label is
  // resolved on the identifier both spellings share. The catalogue handed in is the published one,
  // not the tier's: an add-on the selected tier does not offer is still what the promotion asks for,
  // and printing its raw id instead of its name would read as a different thing.
  const names = required.map((id) => {
    const addon = addons.find((entry) => bareAddonId(entry.id) === bareAddonId(id));
    return (locale === 'ar' ? addon?.nameAr : addon?.nameEn) ?? id;
  });
  return locale === 'ar'
    ? `العرض "${promo.name_ar}" محتاج ${names.join(' أو ')} مع الباقة.`
    : `The "${promo.name_ar}" promotion needs ${names.join(' or ')} on the quote.`;
}

export function QuoteBuilder() {
  const { t, locale } = useI18n();
  // The quote's reference is workspace-scoped, so the sheet is told which workspace it is printing for.
  const { user } = useAuth();
  // The sheet prints civil dates, so there is no sheet until the workspace's timezone is known.
  const timeZone = useWorkspaceTimezone(user?.uid);
  const tiers = KIT.tiers;
  const [published, setPublished] = useState<{ plans: WebsitePlan[]; addons: WebsiteAddon[] } | null>(null);
  const [priceError, setPriceError] = useState(false);
  const [priceRetry, setPriceRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(pricingCatalogueUrl(), { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('Pricing unavailable');
        const payload = await res.json();
        if (payload.version !== 1 || !Array.isArray(payload.plans) || !Array.isArray(payload.addons))
          throw new Error('Pricing unavailable');
        if (!controller.signal.aborted) {
          setPublished(payload);
          setPriceError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPriceError(true);
      });
    return () => controller.abort();
  }, [priceRetry]);
  const [tierId, setTierId] = useState(tiers[0]?.id ?? '');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [extraPages, setExtraPages] = useState('0');
  const [discountKind, setDiscountKind] = useState<'none' | 'percent' | 'amount'>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [discountActor, setDiscountActor] = useState('');
  // The promotion the discount came from, so eligibility can be re-checked when the add-ons change,
  // and the sentence explaining why a promotion was refused or withdrawn.
  const [appliedPromoId, setAppliedPromoId] = useState<string | null>(null);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  // Which promotion the sentence is about. Without it a refusal outlives the reason for it: the
  // owner adds the add-on the promotion asks for and the screen still says it is missing.
  const [noticePromoId, setNoticePromoId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [proposalLang, setProposalLang] = useState<'ar' | 'en'>('ar');
  // A quote draft is a client's details: a name, the scope they were quoted, a negotiated discount. If the
  // signed-in account is replaced under a mounted route, none of that belongs to the next person, so the
  // draft goes rather than following the session. The pricing catalogue is not client data and stays.
  const draftOwner = useRef(user?.uid);
  useEffect(() => {
    if (draftOwner.current === user?.uid) return;
    draftOwner.current = user?.uid;
    setClientName('');
    setTierId(tiers[0]?.id ?? '');
    setAddonIds([]);
    setExtraPages('0');
    setDiscountKind('none');
    setDiscountValue('');
    setDiscountReason('');
    setDiscountActor('');
    setAppliedPromoId(null);
    setPromoNotice(null);
  }, [user?.uid, tiers]);

  const catalogue = useMemo(() => promos(), []);
  const floor = tierFloor(tierId);

  // Only the add-ons the price list says apply to this tier are offered; a price list that says an add-on
  // does not apply to a tier is a decision, not a suggestion.
  const addonHint = (addon: WebsiteAddon, currency: string) => {
    if (addon.priceEgp === null) return locale === 'ar' ? 'حسب عرض السعر' : 'Quoted separately';
    const suffix = addonUnitSuffix(addon.unit, locale);
    const band = addonPriceRange(KIT.addons.find(({ id }) => id === addon.id) ?? {});
    const range =
      band.low === null || band.high === null ? '' : ` · ${formatNumber(band.low)}–${formatNumber(band.high)}`;
    return `${formatNumber(addon.priceEgp)} ${currency}${suffix ? ` ${suffix}` : ''}${range}`;
  };

  const availableAddons = useMemo(
    () =>
      (published?.addons ?? []).filter((addon) => {
        const allowed = KIT.addons.find(({ id }) => id === addon.id)?.applies_to_tier_ids;
        return !allowed?.length || allowed.includes(tierId);
      }),
    [tierId, published],
  );

  // An applied promotion owns the discount and is withdrawn only when its own eligibility changes.
  useEffect(() => {
    if (!appliedPromoId) return;
    const promo = catalogue.find((entry) => entry.id === appliedPromoId);
    if (promo && promoEligible(promo, addonIds)) return;
    setAppliedPromoId(null);
    setDiscountKind('none');
    setDiscountValue('');
    setDiscountReason('');
    setDiscountActor('');
    setPromoNotice(promo ? promoRequirement(promo, locale, published?.addons ?? []) : null);
    setNoticePromoId(promo ? promo.id : null);
  }, [appliedPromoId, addonIds, catalogue, locale, published]);

  // Validate the refused-promotion notice independently from the applied discount. Choosing an
  // eligible promotion clears it in the selection handler; add-on changes clear it once its condition
  // is satisfied, without disturbing another promotion that remains eligible.
  useEffect(() => {
    if (!noticePromoId) return;
    const refused = catalogue.find((entry) => entry.id === noticePromoId);
    if (refused && !promoEligible(refused, addonIds)) return;
    setPromoNotice(null);
    setNoticePromoId(null);
  }, [noticePromoId, addonIds, catalogue]);

  const quote = useMemo(() => {
    if (!published) return { value: null, error: null };
    try {
      return {
        value: buildQuote({
          tierId,
          addonIds,
          published,
          extraPages: Number(extraPages) || 0,
          discount:
            discountKind === 'none'
              ? null
              : {
                  kind: discountKind,
                  value: Number(discountValue) || 0,
                  reason: discountReason,
                  actor: discountActor,
                },
        }),
        error: null as string | null,
      };
    } catch (err) {
      // The owner sees Arabic; the code is the only thing that decides the sentence, and the English
      // message in PricingError never reaches the screen.
      return { value: null, error: err instanceof PricingError ? t(ERROR_KEY[err.code]) : t('websites.quote.failed') };
    }
  }, [tierId, addonIds, extraPages, discountKind, discountValue, discountReason, discountActor, t, published]);

  const money = (amount: number) => `${formatNumber(amount)} ${quote.value?.currency ?? 'EGP'}`;

  // A preset fills the form and nothing else: the price still comes from buildQuote.
  const applyPreset = (preset: QuotePreset) => {
    setTierId(preset.tierId);
    setAddonIds(preset.addonIds);
    setExtraPages(String(preset.extraPages));
  };

  // The sheet prints a snapshot, not a live quote: the same shape the reprint route builds from a
  // stored row, so there is one renderer and one place that decides what the document says.
  const sheetSnapshot = useMemo(
    () =>
      quote.value && timeZone
        ? snapshotFromQuote({
            quote: quote.value,
            tierId,
            addonIds,
            extraPages: Number(extraPages) || 0,
            clientName,
            lang: proposalLang,
            timeZone,
            ...(user?.uid ? { workspaceId: user.uid } : {}),
          })
        : null,
    [quote.value, tierId, addonIds, extraPages, clientName, proposalLang, user?.uid, timeZone],
  );

  if (!published)
    return (
      <div className="crm-stack" role={priceError ? 'alert' : 'status'}>
        <p>
          {priceError
            ? locale === 'ar'
              ? 'الأسعار المنشورة مش متاحة دلوقتي.'
              : 'Published prices are temporarily unavailable.'
            : locale === 'ar'
              ? 'جاري تحميل الأسعار المنشورة'
              : 'Loading published prices'}
        </p>
        {priceError && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPriceError(false);
              setPriceRetry((n) => n + 1);
            }}
          >
            {locale === 'ar' ? 'جرّب تاني' : 'Try again'}
          </Button>
        )}
      </div>
    );

  return (
    <>
      <div className="print:hidden">
        <SplitLayout
          main={
            <SectionCard title={t('websites.quote.title')}>
              <div className="crm-stack">
                <div className="text-xs font-medium text-[var(--muted-foreground)]">{t('websites.quote.presets')}</div>
                <div
                  className="flex flex-wrap gap-[var(--space-2)]"
                  role="group"
                  aria-label={t('websites.quote.presets')}
                >
                  {PRESETS.map((preset) => (
                    <Button key={preset.id} size="sm" variant="outline" onClick={() => applyPreset(preset)}>
                      {locale === 'ar' ? (preset.name_ar ?? preset.name_en) : (preset.name_en ?? preset.name_ar)}
                    </Button>
                  ))}
                </div>
              </div>
              <FormGrid>
                <FormField label={t('websites.quote.tier')}>
                  <Select
                    value={tierId}
                    onValueChange={(next) => {
                      setTierId(next);
                      setAddonIds([]);
                    }}
                  >
                    {tiers.map((tier) => (
                      <option key={tier.id} value={tier.id}>
                        {locale === 'ar' ? (tier.name_ar ?? tier.name) : (tier.name ?? tier.name_ar)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('websites.quote.extraPages')}>
                  <Input
                    type="number"
                    min={0}
                    max={MAX_EXTRA_PAGES}
                    value={extraPages}
                    onChange={(event) => setExtraPages(event.target.value)}
                  />
                </FormField>
              </FormGrid>

              <div className="crm-stack" data-space="loose">
                <div className="text-xs font-medium text-[var(--muted-foreground)]">{t('websites.quote.addons')}</div>
                <Grid columns={2} density="compact">
                  {availableAddons.map((addon) => (
                    <Checkbox
                      key={addon.id}
                      checked={addonIds.includes(addon.id)}
                      disabled={addon.priceEgp === null}
                      onChange={(event) =>
                        setAddonIds((prev) =>
                          event.target.checked ? [...prev, addon.id] : prev.filter((id) => id !== addon.id),
                        )
                      }
                      label={locale === 'ar' ? addon.nameAr : addon.nameEn}
                      hint={addonHint(addon, quote.value?.currency ?? 'EGP')}
                    />
                  ))}
                </Grid>
                <AddonRuleNotice selected={addonIds} catalog={published?.addons ?? []} />
              </div>

              <FormGrid>
                <FormField label={t('websites.quote.catalogue')}>
                  <Select
                    value=""
                    onValueChange={(next) => {
                      const promo = catalogue.find((entry) => entry.id === next);
                      if (!promo) return;
                      // The price list states which add-ons a promotion needs. A percentage discount carries
                      // no such memory, so an ineligible one would price exactly like an eligible one.
                      if (!promoEligible(promo, addonIds)) {
                        setPromoNotice(promoRequirement(promo, locale, published?.addons ?? []));
                        setNoticePromoId(promo.id);
                        return;
                      }
                      setPromoNotice(null);
                      setNoticePromoId(null);
                      setAppliedPromoId(promo.id);
                      setDiscountKind('percent');
                      setDiscountValue(String(promo.percent));
                      setDiscountReason(promo.name_ar);
                      setDiscountActor(t('websites.quote.catalogueActor'));
                    }}
                  >
                    <option value="">{t('websites.quote.pickPromo')}</option>
                    {catalogue.map((promo) => (
                      <option key={promo.id} value={promo.id}>
                        {`${promo.name_ar} · ${promo.percent}%`}
                      </option>
                    ))}
                  </Select>
                </FormField>
                {promoNotice && <StatusText tone="error">{promoNotice}</StatusText>}
                <FormField label={t('websites.quote.discountKind')}>
                  <Select
                    value={discountKind}
                    onValueChange={(next) => {
                      setAppliedPromoId(null);
                      setPromoNotice(null);
                      setNoticePromoId(null);
                      setDiscountKind(next as 'none' | 'percent' | 'amount');
                    }}
                  >
                    <option value="none">{t('websites.quote.noDiscount')}</option>
                    <option value="percent">{t('websites.quote.percent')}</option>
                    <option value="amount">{t('websites.quote.amount')}</option>
                  </Select>
                </FormField>
                {discountKind !== 'none' && (
                  <>
                    <FormField label={t('websites.quote.discountValue')}>
                      <Input
                        type="number"
                        min={0}
                        value={discountValue}
                        onChange={(event) => {
                          setAppliedPromoId(null);
                          setDiscountValue(event.target.value);
                        }}
                      />
                    </FormField>
                    <FormField label={t('websites.quote.discountReason')}>
                      <Input
                        value={discountReason}
                        onChange={(event) => {
                          setAppliedPromoId(null);
                          setDiscountReason(event.target.value);
                        }}
                      />
                    </FormField>
                    <FormField label={t('websites.quote.discountActor')}>
                      <Input
                        value={discountActor}
                        onChange={(event) => {
                          setAppliedPromoId(null);
                          setDiscountActor(event.target.value);
                        }}
                      />
                    </FormField>
                  </>
                )}
              </FormGrid>
            </SectionCard>
          }
          aside={
            <>
              <SectionCard title={t('websites.quote.summaryTitle')}>
                {quote.error ? (
                  <StatusText tone="error">{quote.error}</StatusText>
                ) : quote.value ? (
                  <>
                    {quote.value.lines.map((line) => (
                      <SummaryLine
                        key={line.id}
                        label={lineLabel(line, locale)}
                        value={
                          <>
                            {money(line.amount)} {addonUnitSuffix(line.unit, locale)}
                          </>
                        }
                      />
                    ))}
                    <SummaryLine label={t('websites.quote.subtotal')} value={money(quote.value.subtotal)} />
                    {quote.value.discount && (
                      <SummaryLine
                        label={
                          <>
                            {t('websites.quote.discount')} · {quote.value.discount.reason} ·{' '}
                            {quote.value.discount.actor}
                          </>
                        }
                        value={<>− {money(quote.value.discount.amount)}</>}
                      />
                    )}
                    <SummaryLine
                      total
                      label={locale === 'ar' ? 'إجمالي المشروع (مرة واحدة)' : 'One-time project total'}
                      value={money(quote.value.total)}
                    />
                    {!!quote.value.monthlyTotal && (
                      <SummaryLine
                        total
                        label={locale === 'ar' ? 'الإجمالي الشهري' : 'Monthly total'}
                        value={
                          <>
                            {money(quote.value.monthlyTotal)} {addonUnitSuffix('per_month', locale)}
                          </>
                        }
                      />
                    )}
                    {!!quote.value.yearlyTotal && (
                      <SummaryLine
                        total
                        label={locale === 'ar' ? 'الإجمالي السنوي' : 'Yearly total'}
                        value={
                          <>
                            {money(quote.value.yearlyTotal)} {addonUnitSuffix('per_year', locale)}
                          </>
                        }
                      />
                    )}
                    {quote.value.lines.some((line) => line.unit === 'per_hour') && (
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {locale === 'ar'
                          ? 'أسعار الساعة خارج الإجماليات؛ التكلفة حسب عدد الساعات.'
                          : 'Hourly rates are excluded from totals; the charge depends on hours used.'}
                      </p>
                    )}
                    <div className="text-xs text-[var(--muted-foreground)]">
                      {t('websites.quote.validity')} {quote.value.validityDays} {t('websites.days')}
                    </div>
                    {floor !== null && (
                      <div className="text-xs text-[var(--muted-foreground)]">
                        {t('websites.quote.floor')} {money(floor)}
                      </div>
                    )}
                    {quote.value.notes.map((note) => (
                      <div key={note} className="text-xs text-[var(--muted-foreground)]">
                        {note}
                      </div>
                    ))}
                  </>
                ) : null}
              </SectionCard>
              {quote.value && (
                <SectionCard title={t('websites.proposal.title')}>
                  <FormField label={t('websites.proposal.client')}>
                    <Input
                      value={clientName}
                      onChange={(event) => setClientName(event.target.value)}
                      placeholder={t('websites.proposal.clientPlaceholder')}
                    />
                  </FormField>
                  <div
                    className="flex items-center gap-[var(--space-2)]"
                    role="group"
                    aria-label={t('websites.proposal.language')}
                  >
                    <Button
                      variant={proposalLang === 'ar' ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setProposalLang('ar')}
                    >
                      {t('websites.proposal.arabic')}
                    </Button>
                    <Button
                      variant={proposalLang === 'en' ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setProposalLang('en')}
                    >
                      {t('websites.proposal.english')}
                    </Button>
                    {/* window.print with print styles: the sheet that lands on the page is the sheet on screen. */}
                    <Button size="sm" variant="secondary" onClick={() => window.print()}>
                      {t('websites.proposal.print')}
                    </Button>
                  </div>
                </SectionCard>
              )}
            </>
          }
        />
      </div>
      {quote.value && sheetSnapshot && <ProposalSheet snapshot={sheetSnapshot} />}
    </>
  );
}
