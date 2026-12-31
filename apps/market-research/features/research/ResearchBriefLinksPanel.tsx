import { useCallback, useEffect, useRef, useState } from 'react';
import { callApi } from '@aqar/api-client';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { Alert } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { Locale } from '@aqar/i18n';
import type { ResearchFinding } from './researchService';

type Link = { findingId: string; briefId: string; briefTitle: string };
type Brief = { id: string; title: string };

type Props = { projectId: string; findings: ResearchFinding[]; locale: Locale };

export function ResearchBriefLinksPanel(props: Props) {
  return <ResearchBriefLinksSession key={props.projectId} {...props} />;
}

function ResearchBriefLinksSession({ projectId, findings, locale }: Props) {
  const ar = locale === 'ar';
  const [links, setLinks] = useState<Link[]>([]);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [findingId, setFindingId] = useState('');
  const [briefId, setBriefId] = useState('');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [readError, setReadError] = useState(false);
  const [actionError, setActionError] = useState<{
    message: string;
    retry: () => void;
    operation: 'search' | 'link' | 'unlink' | 'create';
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  // Every read takes a token and only writes while it is still the newest one, so a read that
  // started before a mutation refresh cannot replace the links that refresh brought back.
  const requestGen = useRef(0);
  const load = useCallback(async () => {
    const gen = ++requestGen.current;
    setLoading(true);
    setReadError(false);
    try {
      const result = await callApi<{ links: Link[] }>('research-brief-links', { projectId });
      if (!Array.isArray(result?.links)) throw new Error('Invalid links response');
      if (gen === requestGen.current) setLinks(result.links);
    } catch {
      if (gen === requestGen.current) setReadError(true);
    } finally {
      if (gen === requestGen.current) setLoading(false);
    }
  }, [projectId]);
  useEffect(() => {
    void load();
    return () => { requestGen.current += 1; };
  }, [load]);
  const find = async () => {
    setBusy(true);
    setActionError(null);
    setBriefId('');
    try {
      const result = await callApi<{ briefs: Brief[] }>('research-brief-links', { operation: 'brief-options', search });
      setBriefs(result.briefs);
    } catch {
      setActionError({
        message: ar ? 'تعذر البحث عن الحلول.' : 'Could not search solutions.',
        retry: () => void find(),
        operation: 'search',
      });
    } finally { setBusy(false); }
  };
  const change = async (operation: 'link' | 'unlink', finding: string, brief: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await callApi('research-brief-links', { operation, findingId: finding, briefId: brief });
    } catch {
      setActionError({
        message: operation === 'link'
          ? (ar ? 'تعذر ربط النتيجة بالحل.' : 'Could not link the finding to the solution.')
          : (ar ? 'تعذر فك الربط.' : 'Could not unlink the finding.'),
        retry: () => void change(operation, finding, brief),
        operation,
      });
      return;
    } finally { setBusy(false); }
    setBriefId('');
    void load();
  };
  const create = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await callApi('research-brief-links', { operation: 'create', findingId, title });
    } catch {
      setActionError({
        message: ar
          ? 'تعذر تأكيد إنشاء الحل. حدّث الروابط قبل إعادة المحاولة.'
          : 'Could not confirm solution creation. Refresh linked solutions before trying again.',
        retry: () => void load(),
        operation: 'create',
      });
      return;
    } finally { setBusy(false); }
    setFindingId('');
    setTitle('');
    setBriefId('');
    void load();
  };
  return (
    <SectionCard title={ar ? 'ربط النتائج بالحلول' : 'Findings linked to solutions'} count={links.length || null}>
      {readError && <Alert tone="error">{ar ? 'تعذر تحميل الروابط.' : 'Could not load links.'} <Button size="sm" variant="ghost" onClick={() => void load()}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button></Alert>}
      {actionError && <Alert tone="error">{actionError.message} <Button size="sm" variant="ghost" onClick={() => { const retry = actionError.retry; setActionError(null); retry(); }}>{actionError.operation === 'create' ? (ar ? 'تحديث الروابط' : 'Refresh links') : (ar ? 'إعادة المحاولة' : 'Retry')}</Button></Alert>}
      {loading && <p role="status">{ar ? 'جار تحميل الروابط…' : 'Loading links…'}</p>}
      {!loading && !readError && links.length === 0 && <p>{ar ? 'لا توجد نتائج مرتبطة بحلول بعد.' : 'No findings linked to solutions yet.'}</p>}
      <ul className="crm-stack">
        {links.map((link) => (
          <li key={link.findingId + ':' + link.briefId} className="crm-row">
            <span dir="auto">{findings.find((finding) => finding.id === link.findingId)?.body ?? link.findingId}</span>
            <a className="underline" href={`${DEFAULT_APP_URLS['solution-studio']}/solutions/${encodeURIComponent(link.briefId)}`}>{link.briefTitle}</a>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void change('unlink', link.findingId, link.briefId)}>
              {ar ? 'فك الربط' : 'Unlink'}
            </Button>
          </li>
        ))}
      </ul>
      {findings.length > 0 && (
        <div className="crm-stack">
          <FormField label={ar ? 'النتيجة' : 'Finding'}>
            <Select value={findingId} onChange={(event) => {
              const selected = event.target.value;
              setFindingId(selected);
              setTitle(findings.find((finding) => finding.id === selected)?.body.slice(0, 200) ?? '');
            }}>
              <option value="">{ar ? 'اختر نتيجة' : 'Choose a finding'}</option>
              {findings.map((finding) => <option key={finding.id} value={finding.id}>{finding.body}</option>)}
            </Select>
          </FormField>
          {findingId && (
            <>
              <FormField label={ar ? 'عنوان الحل الجديد' : 'New solution title'}>
                <Input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
              </FormField>
              <Button size="sm" disabled={busy || loading || readError || actionError?.operation === 'create' || !title.trim()} onClick={() => void create()}>
                {ar ? 'إنشاء حل مرتبط' : 'Create linked solution'}
              </Button>
            </>
          )}
          <FormField label={ar ? 'البحث عن حل' : 'Search solutions'}>
            <Input value={search} onChange={(event) => setSearch(event.target.value)} />
          </FormField>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void find()}>{ar ? 'بحث' : 'Search'}</Button>
          {briefs.length > 0 && (
            <FormField label={ar ? 'الحل' : 'Solution'}>
              <Select value={briefId} onChange={(event) => setBriefId(event.target.value)}>
                <option value="">{ar ? 'اختر حلاً' : 'Choose a solution'}</option>
                {briefs.map((brief) => <option key={brief.id} value={brief.id}>{brief.title}</option>)}
              </Select>
            </FormField>
          )}
          <Button size="sm" disabled={busy || !findingId || !briefId} onClick={() => void change('link', findingId, briefId)}>
            {ar ? 'ربط' : 'Link'}
          </Button>
        </div>
      )}
    </SectionCard>
  );
}
