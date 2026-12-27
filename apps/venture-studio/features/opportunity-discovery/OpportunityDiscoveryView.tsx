'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Radar } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, EmptyState, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { Page } from '@aqar/ui/layout';
import { DataCard, FilterCard, LoadMoreCard, RecordItem, RecordList } from '@aqar/ui/workspace';
import { listIdeas, listSectors, type Idea, type IdeaPage, type SectorRef } from '../ideas/ideaService';

/** Validated ideas are the candidates for discovery; CRM opportunities remain in CRM Sales. */
export function OpportunityDiscoveryView() {
  const { locale } = useI18n();
  const copy = locale === 'ar'
    ? { title: 'اكتشاف الفرص', subtitle: 'الأفكار المتحقق منها المرشحة للتطوير إلى فرص.', search: 'بحث في العنوان أو الوصف', sector: 'القطاع', allSectors: 'كل القطاعات', empty: 'لا توجد فرص مرشحة بهذه الفلاتر', noneHere: 'مفيش فرصة مرشحة في المجال والمكان دول.', showAll: 'اعرض كل الفرص', score: 'التقييم' }
    : { title: 'Opportunity discovery', subtitle: 'Validated ideas ready for opportunity exploration.', search: 'Search title or description', sector: 'Sector', allSectors: 'All sectors', empty: 'No candidates match these filters', noneHere: 'No candidate in this market and place.', showAll: 'Show every candidate', score: 'Score' };
  const scope = useScope();
  // The header's market and place narrow the candidates as they narrow the ideas (BR-62, BR-69).
  const inScope = useMemo(
    () => ({ ...(scope.market ? { market: scope.market } : {}), ...(scope.place ? { place: scope.place } : {}) }),
    [scope.market, scope.place],
  );
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [sectors, setSectors] = useState<SectorRef[]>([]);
  const [page, setPage] = useState<IdeaPage | null>(null);
  const [items, setItems] = useState<Idea[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const load = useCallback(async (cursor: IdeaPage['nextCursor'] = null) => {
    const current = ++request.current;
    setLoading(true);
    try {
      const next = await listIdeas({ ...inScope, status: 'validated', search: search.trim() || undefined, sectorId: sector || undefined, cursor, limit: 50 });
      if (current !== request.current) return;
      setItems((previous) => cursor ? [...previous, ...next.ideas] : next.ideas);
      setPage(next);
      setError(null);
    } catch (err) {
      if (current === request.current) setError(formatAppError(err, locale));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [search, sector, locale, inScope]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 300);
    return () => { clearTimeout(timer); request.current += 1; };
  }, [load]);
  useEffect(() => {
    let live = true;
    // The filter is optional: without the taxonomy the list still shows every candidate.
    listSectors().then((next) => { if (live) setSectors(next); }).catch(() => { if (live) setSectors([]); });
    return () => { live = false; };
  }, []);
  return (
    <Page title={copy.title} subtitle={copy.subtitle}>
      <FilterCard search={<SearchInput value={search} onChange={setSearch} placeholder={copy.search} />}>
        <Select value={sector} onValueChange={setSector} aria-label={copy.sector}>
          <option value="">{copy.allSectors}</option>
          {sectors.map((item) => (
            <option key={item.id} value={item.id}>
              {locale === 'ar' ? item.nameAr : item.nameEn}
            </option>
          ))}
        </Select>
      </FilterCard>
      <DataCard
        loading={loading && !page}
        loadingRows={4}
        error={error}
        onRetry={() => void load()}
        empty={
          items.length === 0 && !search.trim() && !sector && (scope.market || scope.place) ? (
            <EmptyState
              icon={Radar}
              title={copy.noneHere}
              headingLevel={2}
              action={
                <Button variant="secondary" size="sm" onClick={() => setScope({ market: '', place: '' })}>
                  {copy.showAll}
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <EmptyState icon={Radar} title={copy.empty} headingLevel={2} />
          ) : null
        }
      >
        <RecordList label={copy.title}>
          {items.map((idea) => (
            <RecordItem
              key={idea.id}
              title={
                <Link href={'/ideas/' + encodeURIComponent(idea.id)} dir="auto">
                  {idea.title}
                </Link>
              }
              detail={
                <>
                  {idea.summary && <p dir="auto">{idea.summary}</p>}
                  {idea.sector && <p>{locale === 'ar' ? idea.sector.nameAr : idea.sector.nameEn}</p>}
                </>
              }
              status={
                idea.evaluation && (
                  <StatusText tone={idea.evaluation.score >= 60 ? 'success' : idea.evaluation.score >= 30 ? 'info' : 'warning'}>
                    {copy.score}: {idea.evaluation.score}
                  </StatusText>
                )
              }
            />
          ))}
        </RecordList>
      </DataCard>
      {!error && page && items.length > 0 && (
        <LoadMoreCard
          shown={items.length}
          hasMore={Boolean(page.hasMore && page.nextCursor)}
          loading={loading}
          onMore={() => void load(page.nextCursor)}
        />
      )}
    </Page>
  );
}
