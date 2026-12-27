'use client';
import { useEffect, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { formatNumber } from '@aqar/ui/formatting';
import { FactsGrid, RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import { Button, LoadingState } from '@aqar/ui/primitives';
import { researchCopy } from './researchCopy';
import { getBrief, type ResearchBrief } from './researchService';

/**
 * What the workspace holds about the market and place of a study, and what is missing or out of date.
 *
 * It is read from the records each time, so a client imported or a price recorded since the last
 * visit is already in it.
 */
export function BriefCard({ market, place }: { market: string; place: string }) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const [brief, setBrief] = useState<ResearchBrief | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    setFailed(false);
    getBrief({ market, place }).then(
      (next) => {
        if (current) setBrief(next);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [market, place, reload]);

  if (failed) {
    return (
      <SectionCard title={copy.brief}>
        <div className="crm-row" data-justify="between">
          <p className="text-sm text-[var(--muted-foreground)]">{copy.briefFailed}</p>
          <Button size="sm" variant="secondary" onClick={() => setReload((count) => count + 1)}>
            {copy.retry}
          </Button>
        </div>
      </SectionCard>
    );
  }
  if (!brief) {
    return (
      <SectionCard title={copy.brief}>
        <LoadingState rows={2} />
      </SectionCard>
    );
  }

  const { clients, competitors, sources } = brief;
  const scope = new URLSearchParams(Object.entries({ market, place }).filter(([, value]) => value)).toString();
  const at = (base: string, path: string) => `${base}${path}${scope ? `?${scope}` : ''}`;
  const crm = DEFAULT_APP_URLS['crm-sales'];
  const gaps = [
    !clients.total && { id: 'noClients', text: copy.gaps.noClients(), href: at(DEFAULT_APP_URLS['growth-operations'], '/imports') },
    !competitors.total && { id: 'noCompetitors', text: copy.gaps.noCompetitors(), href: at('', '/competitors') },
    competitors.noPrice > 0 && { id: 'noPrice', text: copy.gaps.noPrice(formatNumber(competitors.noPrice)), href: at('', '/competitors') },
    competitors.changedPrice > 0 && { id: 'changedPrice', text: copy.gaps.changedPrice(formatNumber(competitors.changedPrice)), href: at('', '/evidence') },
    sources.changed > 0 && { id: 'changedSources', text: copy.gaps.changedSources(formatNumber(sources.changed)), href: at('', '/evidence') },
    competitors.stalePrice > 0 && { id: 'stalePrice', text: copy.gaps.stalePrice(formatNumber(competitors.stalePrice)), href: at('', '/competitors') },
    sources.stale > 0 && { id: 'staleSources', text: copy.gaps.staleSources(formatNumber(sources.stale)), href: at('', '/evidence') },
    clients.siteUnknown > 0 && { id: 'siteUnknown', text: copy.gaps.siteUnknown(formatNumber(clients.siteUnknown)), href: at(crm, '/prospects') },
    clients.noPhone > 0 && { id: 'noPhone', text: copy.gaps.noPhone(formatNumber(clients.noPhone)), href: at(crm, '/prospects') },
  ].filter((gap) => gap !== false);

  return (
    <SectionCard title={copy.brief} description={copy.briefHint}>
      <FactsGrid
        items={[
          { label: copy.briefClients, value: formatNumber(clients.total) },
          { label: copy.briefNeedSite, value: formatNumber(clients.needSite) },
          { label: copy.briefContacted, value: formatNumber(clients.contacted) },
          { label: copy.briefCompetitors, value: formatNumber(competitors.total) },
        ]}
      />
      {gaps.length ? (
        <RecordList label={copy.briefGaps}>
          {gaps.map((gap) => (
            <RecordItem key={gap.id} title={<a href={gap.href}>{gap.text}</a>} />
          ))}
        </RecordList>
      ) : (
        <p className="text-sm text-[var(--muted-foreground)]">{copy.briefClear}</p>
      )}
    </SectionCard>
  );
}
