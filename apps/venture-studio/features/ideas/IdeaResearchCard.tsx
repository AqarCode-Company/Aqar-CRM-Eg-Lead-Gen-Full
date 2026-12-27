'use client';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { useScope } from '@aqar/ui/shell/scope';
import { DataCard, RecordItem, RecordList } from '@aqar/ui/workspace';
import { Button } from '@aqar/ui/primitives';
import { listIdeaResearch, type Idea, type IdeaResearch } from './ideaService';

const RESEARCH = `${DEFAULT_APP_URLS['market-research']}/research`;

/** The research an idea led to, and the way to start more. Both open in Market Research. */
export function IdeaResearchCard({ idea }: { idea: Idea }) {
  const { t } = useI18n();
  const { place } = useScope();
  const [projects, setProjects] = useState<IdeaResearch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    listIdeaResearch(idea.id).then(setProjects, () => setFailed(true));
  }, [idea.id]);
  useEffect(load, [load]);

  const start = () => {
    const query = new URLSearchParams({ idea: idea.id });
    // The study opens on the idea's own market, in the place already picked in the header.
    if (idea.sectorId) {
      query.set('market', idea.sectorId);
      if (place) query.set('place', place);
    }
    window.location.assign(`${RESEARCH}?${query}`);
  };

  return (
    <DataCard
      title={t('ideas.research.title')}
      loading={!projects && !failed}
      loadingRows={2}
      error={failed ? t('ideas.research.failed') : null}
      onRetry={load}
      flush={Boolean(projects?.length)}
      actions={
        <Button size="sm" variant="secondary" onClick={start}>
          {t('ideas.research.start')}
        </Button>
      }
    >
      {projects?.length ? (
        <RecordList label={t('ideas.research.title')}>
          {projects.map((project) => (
            <RecordItem
              key={project.id}
              title={
                <a href={`${RESEARCH}/${encodeURIComponent(project.id)}`} dir="auto">
                  {project.title}
                </a>
              }
            />
          ))}
        </RecordList>
      ) : (
        <p className="text-sm text-[var(--muted-foreground)]">{t('ideas.research.none')}</p>
      )}
    </DataCard>
  );
}
