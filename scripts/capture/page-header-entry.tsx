import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { I18nProvider, useI18n } from '../../src/i18n/I18nContext';
import { Button } from '../../src/components/ui/Primitives';
import { PageHeader } from '../../src/components/ui/PageHeader';
import { PageHeaderActions } from '../../src/components/ui/PageHeaderActions';
import { PageHeaderBadge } from '../../src/components/ui/PageHeaderBadge';

/**
 * A capture harness for the page header, not part of the app.
 *
 * It draws the header each route renders, from that route's own title, subtitle, badge and
 * actions, so one screenshot shows the whole system in one language at one width. The
 * titles and descriptions are the route's real i18n keys and the buttons are the real
 * component; what is not here is the rest of each screen.
 */
const params = new URLSearchParams(window.location.search);
const lang = params.get('lang') === 'en' ? 'en' : 'ar';

type Row = {
  route: string;
  title: string;
  subtitle?: string;
  badge?: 'count' | 'value' | 'status';
  actions?: Array<'secondary' | 'primary' | 'switch'>;
};

const ROUTES: Row[] = [
  { route: '/', title: 'dashboard.title', subtitle: 'dashboard.subtitle', actions: ['secondary', 'primary'] },
  { route: '/prospects', title: 'prospects.title', subtitle: 'prospects.subtitle' },
  { route: '/companies', title: 'companies.title', subtitle: 'companies.subtitle', badge: 'count', actions: ['switch', 'secondary', 'primary'] },
  { route: '/companies/:id', title: 'companies.title', badge: 'status', actions: ['secondary', 'primary'] },
  { route: '/contacts', title: 'contacts.title', subtitle: 'contacts.subtitle', badge: 'count', actions: ['switch', 'secondary'] },
  { route: '/opportunities', title: 'opportunities.title', subtitle: 'opportunities.subtitle', badge: 'value', actions: ['switch'] },
  { route: '/activities', title: 'activities.title', subtitle: 'activities.subtitle', badge: 'count' },
  { route: '/follow-ups', title: 'activities.followUpsTitle', subtitle: 'activities.subtitle', badge: 'count', actions: ['switch'] },
  { route: '/imports', title: 'imports.title', subtitle: 'imports.subtitle' },
  { route: '/competitors', title: 'competitors.title', subtitle: 'competitors.subtitle', actions: ['primary'] },
  { route: '/competitors/overview', title: 'competitors.viewOverview' },
  { route: '/competitors/:id', title: 'competitors.title', badge: 'status', actions: ['secondary'] },
  { route: '/competitors/insights', title: 'competitors.viewInsights' },
  { route: '/competitors/compare', title: 'competitors.compareTitle', subtitle: 'competitors.compareSubtitle' },
  { route: '/competitors/import', title: 'competitors.importTitle', subtitle: 'competitors.importSubtitle' },
  { route: '/competitors/settings', title: 'competitors.settingsTitle', subtitle: 'competitors.settingsSubtitle' },
  { route: '/assistant', title: 'assistant.title' },
  { route: '/campaigns', title: 'nav.campaigns' },
  { route: '/jobs', title: 'jobs.title', subtitle: 'jobs.subtitle' },
  { route: '/social', title: 'social.title', subtitle: 'social.subtitle' },
  { route: '/websites', title: 'websites.title', subtitle: 'websites.subtitle' },
  { route: '/websites/pricing', title: 'websites.pricing.title', subtitle: 'websites.pricing.intro', actions: ['switch'] },
  { route: '/channels', title: 'channels.title', subtitle: 'channels.subtitle', actions: ['primary'] },
  { route: '/matching', title: 'workMatch.title', subtitle: 'workMatch.subtitle', actions: ['secondary', 'primary'] },
  { route: '/reports', title: 'reports.title', subtitle: 'reports.subtitle', actions: ['switch'] },
  { route: '/settings', title: 'settings.title', subtitle: 'settings.subtitle' },
  { route: '/style', title: 'style.title', subtitle: 'style.description' },
];

function SetLocale() {
  const { locale, setLocale } = useI18n();
  useEffect(() => {
    if (locale !== lang) setLocale(lang);
  }, [locale]);
  return null;
}

function Block({ row }: { row: Row }) {
  const { t, dir } = useI18n();
  const badge =
    row.badge === 'count' ? (
      <PageHeaderBadge numeric>{lang === 'ar' ? '١٢٤' : '124'}</PageHeaderBadge>
    ) : row.badge === 'value' ? (
      <>
        <PageHeaderBadge numeric>{lang === 'ar' ? '٢٤' : '24'}</PageHeaderBadge>
        <PageHeaderBadge numeric>
          {t('opportunities.totalValue')}: {lang === 'ar' ? '٨٤٠٠٠' : '84,000'}
        </PageHeaderBadge>
      </>
    ) : row.badge === 'status' ? (
      <PageHeaderBadge tone="danger">{lang === 'ar' ? 'مؤرشفة' : 'Archived'}</PageHeaderBadge>
    ) : undefined;

  const actions = row.actions ? (
    <PageHeaderActions
      primary={row.actions.includes('primary') ? <Button size="sm">{t('common.create')}</Button> : undefined}
      secondary={
        row.actions.includes('secondary') ? (
          <Button variant="secondary" size="sm">
            {t('common.exportCsv')}
          </Button>
        ) : undefined
      }
    >
      {row.actions.includes('switch') ? (
        <Button variant="outline" size="sm">
          {t('common.viewTable')}
        </Button>
      ) : null}
    </PageHeaderActions>
  ) : undefined;

  return (
    <section className="rounded-xl border border-[var(--border)] p-4">
      <p className="mb-2 font-mono-tech text-2xs text-[var(--muted-foreground)]" dir="ltr">
        {row.route}
      </p>
      <PageHeader
        title={t(row.title)}
        subtitle={row.subtitle ? t(row.subtitle) : undefined}
        badge={badge}
        actions={actions}
      />
      <div className="mt-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)]">
        {t('common.noData')}
      </div>
    </section>
  );
}

/**
 * Measurements for the verification run: `?measure=1` prints, in the page, whether the
 * document scrolls sideways, whether any header clips its content, and whether any badge
 * is cut off. A screenshot shows the layout; this says what a screenshot cannot.
 */
function Measure() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const doc = document.documentElement;
      const headers = Array.from(document.querySelectorAll('header'));
      const badges = Array.from(document.querySelectorAll('.crm-badge'));
      const report = {
        width: doc.clientWidth,
        pageScrollsSideways: doc.scrollWidth > doc.clientWidth + 1,
        clippedHeaders: headers.filter((h) => h.scrollWidth > h.clientWidth + 1).length,
        clippedBadges: badges.filter((b) => b.scrollWidth > b.clientWidth + 1).length,
        headers: headers.length,
        badges: badges.length,
      };
      const out = document.createElement('pre');
      out.id = 'measure';
      out.textContent = JSON.stringify(report);
      document.body.appendChild(out);
    }, 600);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}

function Frame() {
  const { dir } = useI18n();
  return (
    <div dir={dir} className="min-h-dvh bg-[var(--canvas)] text-[var(--foreground)]">
      <main className="crm-scroll-content">
        <div className="crm-page-stack">
          {ROUTES.map((row) => (
            <Block key={row.route} row={row} />
          ))}
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <SetLocale />
    <Measure />
    <Frame />
  </I18nProvider>,
);
