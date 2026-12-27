'use client';
import { useEffect, useMemo, useState } from 'react';
import { Checkbox } from '@aqar/ui/choice';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { Alert, FormGrid, Grid, Page } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard, SplitLayout, SummaryLine } from '@aqar/ui/workspace';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { buildQuote, PricingError } from '../websites/pricing';
import { pricingCatalogueUrl } from '../websites/pricingCatalogue';
import { CommercialCatalogPicker } from './CommercialCatalogPicker';
import { ProposalTemplates } from './ProposalTemplates';
import type { ProposalClient } from './proposalService';

/**
 * The screen the next proposal is composed on: the choices in the wide column, and the running
 * total with the templates and the catalogue beside them.
 *
 * It prices from the published catalogue and the save is the server's decision: a figure the price
 * list no longer publishes comes back as a refusal, not a saved row.
 */
export function ProposalComposer({
  client,
  onBack,
  onSaved,
}: {
  client: ProposalClient;
  onBack: () => void;
  onSaved: () => void;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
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

  useEffect(() => {
    const controller = new AbortController();
    fetch(pricingCatalogueUrl(), { cache: 'no-store', signal: controller.signal })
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
    if (!published) return { value: null as ReturnType<typeof buildQuote> | null, error: null as string | null };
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
              : { kind: discountKind, value: Number(discountValue) || 0, reason: discountReason, actor: discountActor },
        }),
        error: null,
      };
    } catch (error) {
      return {
        value: null,
        error:
          error instanceof PricingError
            ? ar
              ? 'الخصم أو الباقة غير مكتملة: راجع القيمة والسبب والاسم.'
              : 'The quote is incomplete: check the discount value, reason and name.'
            : ar
              ? 'مش قادر أحسب العرض.'
              : 'The quote could not be built.',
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
      onSaved();
    } catch {
      setNotice(ar ? 'الحفظ اترفض. راجع الأسعار أو الخصم.' : 'The save was refused. Check the prices or the discount.');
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
      <SplitLayout
        main={
          <>
            <SectionCard title={ar ? 'العميل والباقة' : 'Client and tier'}>
              <FormField label={ar ? 'اسم العميل' : 'Client name'} required>
                <Input value={clientName} onChange={(event) => setClientName(event.target.value)} />
              </FormField>
              <FormGrid>
                <FormField label={ar ? 'الباقة' : 'Tier'}>
                  <Select
                    value={tierId}
                    onValueChange={(next) => {
                      setTierId(next);
                      setAddonIds([]);
                    }}
                  >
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
              </FormGrid>
            </SectionCard>

            <SectionCard title={ar ? 'إضافات' : 'Add-ons'} count={addonIds.length || undefined}>
              <Grid columns={2} density="compact">
                {(published?.addons ?? []).map((addon) => (
                  <Checkbox
                    key={addon.id}
                    checked={addonIds.includes(addon.id)}
                    disabled={addon.priceEgp === null}
                    onChange={(event) =>
                      setAddonIds((previous) =>
                        event.target.checked ? [...previous, addon.id] : previous.filter((id) => id !== addon.id),
                      )
                    }
                    label={ar ? addon.nameAr : addon.nameEn}
                  />
                ))}
              </Grid>
            </SectionCard>

            <SectionCard title={ar ? 'الخصم' : 'Discount'}>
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
                  <SummaryLine
                    total
                    label={ar ? 'الإجمالي' : 'Total'}
                    value={`${formatNumber(quote.value.total)} ${quote.value.currency}`}
                  />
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

            <ProposalTemplates
              client={client}
              current={{ tierId, addonIds, extraPages: Number(extraPages) || 0, language: ar ? 'ar' : 'en' }}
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
            />

            {published && (
              <CommercialCatalogPicker
                plans={published.plans}
                addons={published.addons}
                onPick={(kind, id) => {
                  if (kind === 'package') {
                    setTierId(id);
                    setAddonIds([]);
                  } else setAddonIds((previous) => (previous.includes(id) ? previous : [...previous, id]));
                }}
              />
            )}
          </>
        }
      />
    </Page>
  );
}
