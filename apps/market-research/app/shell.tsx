'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@aqar/i18n';
import { AppShell, ShellLocaleSwitch, shellLabels } from '@aqar/ui/shell';
import type { ShellNavGroup } from '@aqar/ui/shell';

/**
 * This application's route table, inside the shared shell.
 *
 * The shell itself is `@aqar/ui/shell`: one header, one sidebar, one footer, parameterised. What is
 * here is the only part that belongs to this application - the routes it serves today - plus the
 * wiring the App Router needs: the current path decides which item is marked as the page.
 */
type Route = { href: string; key: string };

/** At least one route: every application serves something, and the first is the fallback. */
const NAV: readonly [Route, ...Route[]] = [
  { href: '/competitors', key: 'competitors.viewDirectory' },
  { href: '/competitors/overview', key: 'competitors.viewOverview' },
  { href: '/competitors/import', key: 'competitors.viewImport' },
  { href: '/competitors/compare', key: 'competitors.viewCompare' },
  { href: '/competitors/intelligence', key: 'competitors.viewIntel' },
  { href: '/competitors/insights', key: 'competitors.viewInsights' },
  { href: '/competitors/settings', key: 'competitors.viewSettings' },
];

/** The most specific route wins, so a sub-route does not also light up the section above it. */
function activeItem(pathname: string) {
  const matches = NAV.filter(
    (item) => pathname === item.href || (item.href !== '/' && pathname.startsWith(`${item.href}/`)),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0] ?? NAV[0];
}

export function AppShellHost({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const active = activeItem(pathname);
  const { t } = useI18n();
  const navGroups: ShellNavGroup[] = [
    {
      title: t('competitors.title'),
      items: NAV.map((item) => ({ id: item.href, label: t(item.key), href: item.href })),
    },
  ];
  return (
    <AppShell
      brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
      navGroups={navGroups}
      activeHref={active.href}
      title={t(active.key)}
      labels={shellLabels(t)}
      sidebarActions={<ShellLocaleSwitch />}
      linkComponent={Link}
    >
      {children}
    </AppShell>
  );
}
