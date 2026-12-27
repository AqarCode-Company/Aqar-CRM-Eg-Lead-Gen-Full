'use client';
import { useEffect, useState } from 'react';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Alert, Inset } from '@aqar/ui/layout';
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
  /** Rejects with the reason when the deal cannot start a project. */
  onStart: (opportunityId: string) => Promise<void>;
}) {
  const copy = COPY[locale];
  const [deals, setDeals] = useState<WonOpportunity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetchWonOpportunities()
      .then((next) => { if (live) setDeals(next); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  if (failed) return <p className="crm-card-heading-note">{copy.failed}</p>;
  if (!deals) return null;
  if (!deals.length) return <p className="crm-card-heading-note">{copy.none}</p>;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await onStart(chosen);
    } catch (failure) {
      setError(formatAppError(failure, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Inset surface="muted">
      <div className="crm-row" data-align="end" data-space="loose">
      <FormField label={copy.field} className="min-w-0 flex-1">
        <Select value={chosen} onValueChange={setChosen}>
          <option value="">{copy.choose}</option>
          {deals.map((deal) => (
            <option key={deal.id} value={deal.id}>
              {deal.companyName ? `${deal.title} · ${deal.companyName}` : deal.title}
            </option>
          ))}
        </Select>
      </FormField>
      <Button type="button" variant="secondary" size="sm" loading={busy} disabled={!chosen} onClick={() => void start()}>
        {copy.start}
      </Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </Inset>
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
