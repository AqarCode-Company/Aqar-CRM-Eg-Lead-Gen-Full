import { useCallback, useEffect, useState } from 'react';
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
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => {
    const result = await callApi<{ links: Link[] }>('research-brief-links', { projectId });
    if (!Array.isArray(result.links)) throw new Error('Invalid links response');
    setLinks(result.links);
  }, [projectId]);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(false);
    callApi<{ links: Link[] }>('research-brief-links', { projectId }).then(
      (result) => {
        if (!live) return;
        if (Array.isArray(result?.links)) setLinks(result.links);
        else setError(true);
      },
      () => { if (live) setError(true); },
    ).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [projectId, revision]);
  const find = async () => {
    setBusy(true);
    setError(false);
    setBriefId('');
    try {
      const result = await callApi<{ briefs: Brief[] }>('research-brief-links', { operation: 'brief-options', search });
      setBriefs(result.briefs);
    } catch { setError(true); } finally { setBusy(false); }
  };
  const change = async (operation: 'link' | 'unlink', finding: string, brief: string) => {
    setBusy(true);
    setError(false);
    try {
      await callApi('research-brief-links', { operation, findingId: finding, briefId: brief });
      await load();
      setBriefId('');
    } catch { setError(true); } finally { setBusy(false); }
  };
  const create = async () => {
    setBusy(true);
    setError(false);
    try {
      await callApi('research-brief-links', { operation: 'create', findingId, title });
      setFindingId('');
      setTitle('');
      setBriefId('');
      await load();
    } catch { setError(true); } finally { setBusy(false); }
  };
  return (
    <SectionCard title={ar ? 'ربط النتائج بالحلول' : 'Findings linked to solutions'} count={links.length || null}>
      {error && <Alert tone="error">{ar ? 'تعذر تحميل أو تحديث الروابط.' : 'Could not load or update links.'} <Button size="sm" variant="ghost" onClick={() => setRevision((value) => value + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button></Alert>}
      {loading && <p role="status">{ar ? 'جار تحميل الروابط…' : 'Loading links…'}</p>}
      {!loading && !error && links.length === 0 && <p>{ar ? 'لا توجد نتائج مرتبطة بحلول بعد.' : 'No findings linked to solutions yet.'}</p>}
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
              <Button size="sm" disabled={busy || !title.trim()} onClick={() => void create()}>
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
