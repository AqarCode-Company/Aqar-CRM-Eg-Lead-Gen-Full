'use client';

import Link from 'next/link';
import { CheckCircle2, Lightbulb, Radar, Search } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { useHomeFigures, WorkspaceHome } from '@aqar/ui/workspace';
import { listIdeas } from '../ideas/ideaService';

const FIGURE_LIMIT = 50;

/** Counts what the first page of each status holds: "50+" is honest where the server pages. */
async function readFigures() {
  const count = async (status?: string) => {
    const page = await listIdeas({ status, limit: FIGURE_LIMIT });
    return page.hasMore ? `${page.ideas.length}+` : String(page.ideas.length);
  };
  const [all, review, validated] = await Promise.all([count(), count('under_review'), count('validated')]);
  return { all, review, validated };
}

/** The application's home, on the shared `WorkspaceHome`: only the words and the figures are its own. */
export function HomeView({ ownerName }: { ownerName: string }) {
  const { t, locale } = useI18n();
  const ar = locale === 'ar';
  const figures = useHomeFigures(readFigures);
  return (
    <WorkspaceHome
      title={t('nav.apps.ventureStudio')}
      subtitle={ownerName}
      linkComponent={Link}
      summary={[
        { label: ar ? 'كل الأفكار' : 'All ideas', value: figures?.all ?? '—', icon: Lightbulb },
        { label: t('ideas.statuses.under_review'), value: figures?.review ?? '—', icon: Search, tone: 'info' },
        { label: t('ideas.statuses.validated'), value: figures?.validated ?? '—', icon: CheckCircle2, tone: 'success' },
      ]}
      destinationsLabel={ar ? 'الشاشات' : 'Screens'}
      destinations={[
        {
          href: '/ideas',
          title: t('nav.ideas'),
          description: ar ? 'سجّل الفرضيات وحرّكها لحد التحقق.' : 'Capture hypotheses and move them to validation.',
          icon: Lightbulb,
        },
        {
          href: '/opportunity-discovery',
          title: t('nav.opportunityDiscovery'),
          description: ar ? 'الأفكار المتحقق منها والجاهزة تبقى فرص.' : 'Validated ideas ready to become opportunities.',
          icon: Radar,
        },
      ]}
    />
  );
}
