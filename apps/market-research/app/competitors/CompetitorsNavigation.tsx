'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@aqar/i18n';

const views = [
  { href: '/competitors', label: 'competitors.viewDirectory' },
  { href: '/competitors/overview', label: 'competitors.viewOverview' },
  { href: '/competitors/import', label: 'competitors.viewImport' },
  { href: '/competitors/compare', label: 'competitors.viewCompare' },
  { href: '/competitors/intelligence', label: 'competitors.viewIntel' },
  { href: '/competitors/insights', label: 'competitors.viewInsights' },
  { href: '/competitors/settings', label: 'competitors.viewSettings' },
] as const;

export function CompetitorsNavigation() {
  const pathname = usePathname();
  const { t } = useI18n();
  return (
    <nav aria-label={t('competitors.title')} className="flex flex-wrap gap-2">
      {views.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? 'page' : undefined}
          className={`rounded-md border px-3 py-2 text-sm ${pathname === href ? 'border-[var(--accent)] text-[var(--accent-text)]' : 'border-[var(--border)]'}`}
        >
          {t(label)}
        </Link>
      ))}
    </nav>
  );
}
