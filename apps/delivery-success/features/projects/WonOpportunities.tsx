'use client';
import { useEffect, useState } from 'react';
import type { Locale } from '@aqar/i18n';
import { Button, FormField, Select } from '@aqar/ui/primitives';
import { fetchWonOpportunities, type WonOpportunity } from './projectService';

/**
 * Start delivery from a deal that was won.
 *
 * The deal already names the client and the work, so nothing is typed twice and the project keeps its
 * link to the opportunity that sold it.
 */
export function WonOpportunities({
  locale,
  onStart,
}: {
  locale: Locale;
  onStart: (opportunityId: string) => Promise<boolean>;
}) {
  const copy = COPY[locale];
  const [deals, setDeals] = useState<WonOpportunity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchWonOpportunities()
      .then((next) => { if (live) setDeals(next); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  if (failed) return <p className="crm-foundation-text">{copy.failed}</p>;
  if (!deals) return null;
  if (!deals.length) return <p className="crm-foundation-text">{copy.none}</p>;

  const start = async () => {
    setBusy(true);
    try {
      if (await onStart(chosen)) setChosen('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-row">
      <FormField label={copy.field}>
        <Select value={chosen} onValueChange={setChosen}>
          <option value="">{copy.choose}</option>
          {deals.map((deal) => (
            <option key={deal.id} value={deal.id}>
              {deal.companyName ? `${deal.title} · ${deal.companyName}` : deal.title}
            </option>
          ))}
        </Select>
      </FormField>
      <Button variant="secondary" size="sm" loading={busy} disabled={!chosen} onClick={() => void start()}>
        {copy.start}
      </Button>
    </div>
  );
}

const COPY = {
  en: {
    field: 'Won opportunity',
    choose: 'Choose a won deal',
    start: 'Start delivery',
    none: 'No won opportunity yet. A deal marked won in CRM Sales can start its delivery here.',
    failed: 'Won opportunities could not be loaded. The project can still be created by name.',
  },
  ar: {
    field: 'فرصة مكسوبة',
    choose: 'اختار صفقة مكسوبة',
    start: 'ابدأ التسليم',
    none: 'مفيش فرصة مكسوبة لسه. أي صفقة تتعلّم مكسوبة في المبيعات تقدر تبدأ تسليمها من هنا.',
    failed: 'الفرص المكسوبة ماتحمّلتش. لسه تقدر تنشئ المشروع بالاسم.',
  },
} as const;
