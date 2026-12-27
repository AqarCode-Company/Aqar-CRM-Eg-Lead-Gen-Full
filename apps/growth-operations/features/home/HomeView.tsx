'use client';
import Link from 'next/link';
import { Bot, CalendarRange, GitBranch, Send, Share2, ScrollText } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { WorkspaceHome } from '@aqar/ui/workspace';

/**
 * Growth & Operations' front page, behind the session gate.
 *
 * The app has no home data of its own: campaigns, channels, social and reports each own a screen,
 * and none of them aggregate here yet. So the page says what it will hold and sends the reader to
 * the screens that do exist, on the same launch cards every other application opens with.
 *
 * It is a view, not a route: the route's gate decides whether anyone gets here at all.
 */
const SCREENS = [
  { href: '/campaigns', key: 'campaigns', icon: Send },
  { href: '/channels', key: 'channels', icon: CalendarRange },
  { href: '/social', key: 'social', icon: Share2 },
  { href: '/assistant', key: 'assistant', icon: Bot },
  { href: '/workflows', key: 'workflows', icon: GitBranch },
  { href: '/reports', key: 'reports', icon: ScrollText },
] as const;

export function GrowthHomeView() {
  const { t } = useI18n();
  return (
    <WorkspaceHome
      title={t('home.title')}
      subtitle={t('home.subtitle')}
      destinationsLabel={t('home.destinations')}
      destinations={SCREENS.map((screen) => ({
        href: screen.href,
        title: t(`nav.${screen.key}`),
        description: t(`home.screens.${screen.key}`),
        icon: screen.icon,
      }))}
      linkComponent={Link}
    />
  );
}
