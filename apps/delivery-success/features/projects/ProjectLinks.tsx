'use client';
import { useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Alert } from '@aqar/ui/layout';
import { Button, Dialog, FormField, Input } from '@aqar/ui/primitives';
import type { DeliveryProject } from './projectService';

type LinkKind = 'company' | 'opportunity';
interface SearchResult {
  type: string;
  id: string;
  label: string;
  secondary: string | null;
}

export function ProjectLinks({ project, locale, busy, onSave }: {
  project: DeliveryProject;
  locale: Locale;
  busy?: boolean;
  onSave: (links: { companyId?: string; opportunityId?: string }) => Promise<void>;
}) {
  const copy = locale === 'ar'
    ? { edit: 'تعديل روابط المشروع', search: 'ابحث عن شركة أو فرصة', clear: 'إزالة الربط', close: 'إغلاق', empty: 'لا توجد نتائج', error: 'تعذر البحث، حاول مرة أخرى', company: 'الشركة', opportunity: 'الفرصة' }
    : { edit: 'Edit project links', search: 'Search companies or opportunities', clear: 'Remove link', close: 'Close', empty: 'No results', error: 'Search failed. Try again.', company: 'Company', opportunity: 'Opportunity' };
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    setResults([]);
    setFailed(false);
    setSearching(false);
    if (!open || query.trim().length < 2) return;
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      void callApi<{ results?: SearchResult[] }>('global-search', { query: query.trim() }, controller.signal)
        .then((result) => { if (!controller.signal.aborted) setResults((result.results ?? []).filter((r) => r.type === 'company' || r.type === 'opportunity')); })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query]);
  const link = async (kind: LinkKind, id: string) => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(kind === 'company' ? { companyId: id } : { opportunityId: id });
      setQuery('');
    } catch (error) {
      setSaveError(formatAppError(error, locale));
    } finally {
      setSaving(false);
    }
  };
  const act = (label: string, run: () => void) => (
    <Button type="button" variant="secondary" size="sm" disabled={busy || saving} onClick={run}>{label}</Button>
  );
  return (
    <>
      <div className="crm-row">{act(copy.edit, () => setOpen(true))}</div>
      <Dialog open={open} onClose={() => setOpen(false)} title={copy.edit} closeLabel={copy.close}>
        <div className="crm-stack" data-space="loose">
          <FormField label={copy.search}>
            <Input value={query} onChange={(event) => setQuery(event.target.value)} />
          </FormField>
          {failed && <Alert tone="error">{copy.error}</Alert>}
          {saveError && <Alert tone="error">{saveError}</Alert>}
          {!searching && !failed && query.trim().length >= 2 && !results.length && (
            <p className="crm-card-heading-note">{copy.empty}</p>
          )}
          {results.length > 0 && (
            <ul className="crm-row">
              {results.map((result) => (
                <li key={result.type + ':' + result.id}>
                  {act(`${result.type === 'company' ? copy.company : copy.opportunity} · ${result.label}`, () => void link(result.type as LinkKind, result.id))}
                </li>
              ))}
            </ul>
          )}
          {(project.companyId || project.opportunityId) && (
            <div className="crm-row" data-divider="top">
              {project.companyId && act(`${copy.clear} · ${copy.company}`, () => void link('company', ''))}
              {project.opportunityId && act(`${copy.clear} · ${copy.opportunity}`, () => void link('opportunity', ''))}
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
