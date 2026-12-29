'use client';
import { useState } from 'react';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { Button } from '@aqar/ui/primitives';
import { Alert, Stack } from '@aqar/ui/layout';
import { formatNumber } from '@aqar/ui/formatting';
import { pricingCatalogueUrl } from '../websites/pricingCatalogue';
import type { ProposalClient, UpsellContext } from './proposalService';
import { selectUpsellAddons } from './selectUpsellAddons';

export function UpsellSuggestions({ proposalId, client, ar, onStart }: {
  proposalId: string; client: ProposalClient; ar: boolean; onStart: (companyId: string, addonId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ context: UpsellContext; published: { plans: WebsitePlan[]; addons: WebsiteAddon[] } } | null>(null);
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    setLoading(true);
    setFailed(false);
    setResult(null);
    try {
      if (!client.upsellContext) throw new Error('Unavailable');
      const [context, response] = await Promise.all([client.upsellContext(proposalId), fetch(pricingCatalogueUrl(), { cache: 'no-store' })]);
      if (!response.ok) throw new Error('Unavailable');
      const published = await response.json();
      if (!Array.isArray(published.plans) || !Array.isArray(published.addons)) throw new Error('Unavailable');
      setResult({ context, published });
    } catch { setFailed(true); } finally { setLoading(false); }
  };
  const suggestions = result ? selectUpsellAddons(result.context, result.published) : [];
  return <Stack space="tight">
    <Button size="sm" variant="outline" onClick={() => void toggle()} aria-expanded={open} disabled={loading}>
      {ar ? 'اقتراح خدمات إضافية' : 'Suggest additional services'}
    </Button>
    {open && (loading ? <p>{ar ? 'جاري المراجعة…' : 'Checking…'}</p> : failed ?
      <Alert tone="error">{ar ? 'تعذرت قراءة الاقتراحات. اقفل وافتح للمحاولة تاني.' : 'Suggestions could not be loaded. Close and reopen to retry.'}</Alert> :
      result && (suggestions.length ? suggestions.map(({ addon, requirements }) => <Stack key={addon.id} space="tight">
        <p><bdi>{ar ? addon.nameAr : addon.nameEn}</bdi> · <bdi>{formatNumber(addon.priceEgp!)} EGP</bdi></p>
        <p>{ar ? 'الاحتياجات المرتبطة' : 'Linked requirements'}: {requirements.join('، ')}</p>
        <Button size="sm" variant="secondary" onClick={() => onStart(result.context.companyId, addon.id)}>
          {ar ? 'راجع في عرض جديد' : 'Review in a new proposal'}
        </Button>
      </Stack>) : <p>{ar ? 'مفيش إضافات منشورة مرتبطة باحتياج ومش موجودة في عروض مقبولة.' : 'No published add-ons linked to a requirement are missing from accepted proposals.'}</p>))}
  </Stack>;
}
