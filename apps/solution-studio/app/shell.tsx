'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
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
  { href: '/', key: 'nav.dashboard' },
];

/** The most specific route wins, so a sub-route does not also light up the section above it. */
function activeItem(pathname: string) {
  const matches = NAV.filter(
    (item) => pathname === item.href || (item.href !== '/' && pathname.startsWith(`${item.href}/`)),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0] ?? NAV[0];
}

/**
 * This application mounts no provider of its own, so the shell brings the locale provider it reads
 * from. The body is a child of that provider: a component cannot read the context it renders in.
 */
export function AppShellHost({ children, initialLocale }: { children: React.ReactNode; initialLocale: Locale }) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <Shell>{children}</Shell>
    </I18nProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const active = activeItem(pathname);
  const { t } = useI18n();
  const navGroups: ShellNavGroup[] = [
    {
      title: t('nav.groupWorkspace'),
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
