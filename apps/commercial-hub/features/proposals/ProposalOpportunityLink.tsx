'use client';
import { useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import { Alert } from '@aqar/ui/layout';
import { Button, Dialog, FormField, Input } from '@aqar/ui/primitives';
import type { Proposal } from './proposalService';

/** Link the offer to its deal. The API checks that both belong to the same company. */
export function ProposalOpportunityLink({ proposal, ar, onSaved }: {
  proposal: Proposal;
  ar: boolean;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ id: string; label: string }>>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setResults([]);
    setError(false);
    if (!open || query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void callApi<{ results?: Array<{ type: string; id: string; label: string }> }>(
        'global-search', { query: query.trim() }, controller.signal,
      ).then((result) => {
        if (!controller.signal.aborted) setResults((result.results ?? []).filter((item) => item.type === 'opportunity'));
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query]);
  const save = async (opportunityId: string | null) => {
    setBusy(true);
    setError(false);
    try {
      await callApi('commercial-proposal-save', { id: proposal.id, linkOpportunity: true, opportunityId });
      setOpen(false);
      setQuery('');
      onSaved();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
      {ar ? 'ربط الفرصة' : 'Link opportunity'}
    </Button>
    <Dialog open={open} onClose={() => setOpen(false)} title={ar ? 'ربط العرض بالفرصة' : 'Link proposal to opportunity'} closeLabel={ar ? 'إغلاق' : 'Close'}>
      <div className="crm-stack" data-space="loose">
        {proposal.opportunityId && <p>{ar ? 'الفرصة المرتبطة' : 'Linked opportunity'} · <bdi>{proposal.opportunityId}</bdi></p>}
        <FormField label={ar ? 'ابحث عن فرصة لنفس الشركة' : 'Search opportunities for this company'}>
          <Input value={query} onChange={(event) => setQuery(event.target.value)} />
        </FormField>
        {error && <Alert tone="error">{ar ? 'تعذر الربط أو البحث. تأكد أن الفرصة لنفس الشركة.' : 'Search or linking failed. Check that the opportunity belongs to this company.'}</Alert>}
        {results.map((item) => <Button key={item.id} size="sm" variant="secondary" disabled={busy} onClick={() => void save(item.id)}>{item.label}</Button>)}
        {proposal.opportunityId && <Button size="sm" variant="outline" disabled={busy} onClick={() => void save(null)}>{ar ? 'إزالة الربط' : 'Remove link'}</Button>}
      </div>
    </Dialog>
  </>;
}
