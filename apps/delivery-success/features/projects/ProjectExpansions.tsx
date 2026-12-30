'use client';

import { useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { DeliveryExpansion } from '@aqar/contracts';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Alert } from '@aqar/ui/layout';
import { Button, FormField, Input } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { DeliveryProject } from './projectService';

export function ProjectExpansions({ project, initial, locale }: {
  project: DeliveryProject; initial: DeliveryExpansion[]; locale: Locale;
}) {
  const copy = locale === 'ar'
    ? { title: 'فرص التوسع', search: 'ابحث عن فرصة للشركة', link: 'ربط الفرصة', remove: 'إزالة الربط', empty: 'لا توجد فرص توسع مرتبطة.', ready: 'يمكن الربط بعد تسليم المشروع وربطه بشركة.', failed: 'تعذر البحث.' }
    : { title: 'Expansion opportunities', search: 'Search for a company opportunity', link: 'Link opportunity', remove: 'Remove link', empty: 'No expansion opportunities linked.', ready: 'Link a company and deliver the project to add an expansion.', failed: 'Search failed.' };
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ id: string; label: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canLink = Boolean(project.companyId && ['delivered', 'closed'].includes(project.status));

  useEffect(() => {
    setResults([]);
    if (!canLink || query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void callApi<{ results: Array<{ id: string; label: string; type: string }> }>(
        'global-search', { query: query.trim() }, controller.signal,
      ).then(result => {
        if (!controller.signal.aborted) setResults(result.results.filter(item => item.type === 'opportunity'));
      }).catch(() => { if (!controller.signal.aborted) setError(copy.failed); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [canLink, query, copy.failed]);

  async function change(opportunityId: string, remove = false) {
    setBusy(true);
    setError(null);
    try {
      const result = await callApi<{ expansions: DeliveryExpansion[] }>('delivery-project-expansion-link',
        { projectId: project.id, opportunityId, remove });
      setItems(result.expansions);
      setQuery('');
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally { setBusy(false); }
  }

  return <SectionCard title={copy.title}>
    {error && <Alert tone="error">{error}</Alert>}
    {!items.length && <p>{copy.empty}</p>}
    <ul className="crm-stack">{items.map(item => <li key={item.id} className="crm-row">
      <span>{item.title}</span>
      <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void change(item.id, true)}>{copy.remove}</Button>
    </li>)}</ul>
    {canLink ? <>
      <FormField label={copy.search}><Input value={query} onChange={event => { setError(null); setQuery(event.target.value); }} /></FormField>
      <ul className="crm-stack">{results.filter(result => !items.some(item => item.id === result.id)).map(result =>
        <li key={result.id}><Button type="button" variant="secondary" size="sm" disabled={busy}
          onClick={() => void change(result.id)}>{copy.link} · {result.label}</Button></li>)}</ul>
    </> : <p>{copy.ready}</p>}
  </SectionCard>;
}
