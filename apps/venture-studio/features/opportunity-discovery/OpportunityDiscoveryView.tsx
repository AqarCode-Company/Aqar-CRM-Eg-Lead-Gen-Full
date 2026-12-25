'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Radar } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, EmptyState, ErrorState, FormField, Input, LoadingState } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { listIdeas, type Idea, type IdeaPage } from '../ideas/ideaService';

/** Validated ideas are the candidates for discovery; CRM opportunities remain in CRM Sales. */
export function OpportunityDiscoveryView() {
  const { locale } = useI18n();
  const copy = locale === 'ar'
    ? { title: 'اكتشاف الفرص', subtitle: 'الأفكار المتحقق منها المرشحة للتطوير إلى فرص.', search: 'بحث في العنوان أو الوصف', sector: 'معرّف القطاع', empty: 'لا توجد فرص مرشحة بهذه الفلاتر', retry: 'إعادة المحاولة', more: 'المزيد', score: 'التقييم', open: 'فتح الفكرة' }
    : { title: 'Opportunity discovery', subtitle: 'Validated ideas ready for opportunity exploration.', search: 'Search title or description', sector: 'Sector ID', empty: 'No candidates match these filters', retry: 'Retry', more: 'Load more', score: 'Score', open: 'Open idea' };
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [page, setPage] = useState<IdeaPage | null>(null);
  const [items, setItems] = useState<Idea[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (cursor: IdeaPage['nextCursor'] = null) => {
    setLoading(true);
    try {
      const next = await listIdeas({ status: 'validated', search: search.trim() || undefined, sectorId: sector.trim() || undefined, cursor, limit: 50 });
      setItems((previous) => cursor ? [...previous, ...next.ideas] : next.ideas);
      setPage(next);
      setError(null);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [search, sector, locale]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [load]);
  return <section className="crm-foundation">
    <PageHeader title={copy.title} subtitle={copy.subtitle} />
    <section className="crm-foundation-card crm-stack">
      <FormField label={copy.search}><Input value={search} onChange={(e) => setSearch(e.target.value)} /></FormField>
      <FormField label={copy.sector}><Input value={sector} onChange={(e) => setSector(e.target.value)} /></FormField>
    </section>
    {error ? <ErrorState message={error} onRetry={() => void load()} retryLabel={copy.retry} />
      : loading && !page ? <LoadingState rows={4} />
      : items.length === 0 ? <EmptyState icon={Radar} title={copy.empty} />
      : <section className="crm-foundation-card crm-stack">
          {items.map((idea) => <article key={idea.id} className="crm-stack">
            <h2 className="crm-foundation-title" dir="auto">{idea.title}</h2>
            {idea.summary && <p dir="auto">{idea.summary}</p>}
            <p>{idea.sector ? (locale === 'ar' ? idea.sector.nameAr : idea.sector.nameEn) : ''}{idea.evaluation ? ' · ' + copy.score + ': ' + idea.evaluation.score : ''}</p>
            <Link className="crm-foundation-accent" href={'/ideas/' + encodeURIComponent(idea.id)}>{copy.open}</Link>
          </article>)}
          {page?.hasMore && page.nextCursor && <Button disabled={loading} onClick={() => void load(page.nextCursor)}>{copy.more}</Button>}
        </section>}
  </section>;
}
