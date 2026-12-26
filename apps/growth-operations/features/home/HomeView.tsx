'use client';
import Link from 'next/link';
import { Megaphone } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { PageHeader, Row } from '@aqar/ui/layout';
import { EmptyState } from '@aqar/ui/primitives';

/**
 * Growth & Operations' front page, behind the session gate.
 *
 * The app has no home data of its own: campaigns, channels, social and reports each own a screen,
 * and none of them aggregate here yet. So the page says what it will hold and sends the reader to
 * the screens that do exist, instead of describing the stack it was built with. The words live in
 * the dictionaries, in both languages, so the page reads in the language the layout already chose
 * from the cookie.
 *
 * It is a view, not a route: the route's gate decides whether anyone gets here at all.
 */
const SCREENS = [
  { href: '/campaigns', key: 'nav.campaigns' },
  { href: '/channels', key: 'nav.channels' },
  { href: '/social', key: 'nav.social' },
  { href: '/reports', key: 'nav.reports' },
] as const;

export function GrowthHomeView() {
  const { t } = useI18n();

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('home.title')} description={t('home.subtitle')} />
      <EmptyState
        icon={Megaphone}
        headingLevel={2}
        title={t('home.emptyTitle')}
        description={t('home.emptyBody')}
        action={
          <Row space="tight">
            {SCREENS.map((screen) => (
              <Link
                key={screen.href}
                href={screen.href}
                className="text-sm font-medium text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]"
              >
                {t(screen.key)}
              </Link>
            ))}
          </Row>
        }
      />
    </div>
  );
}
