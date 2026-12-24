'use client';
import Link from 'next/link';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import type { WorkspaceSummary } from '../workspace/workspaceService';

/**
 * The app's home, on the workspace it is signed in to.
 *
 * The copy is the app's own, so it lives here in both languages instead of in the shared i18n
 * dictionary: this screen is not in the legacy navigation yet, and a shared key nobody else reads
 * would be a second source for one screen's words.
 *
 * Nothing here styles itself: the card and the stack are the shared primitives' classes, and the
 * header is the shared `PageHeader`, so light/dark, RTL and the type scale come from the tokens.
 */
export function HomeView({ workspace, locale }: { workspace: WorkspaceSummary; locale: Locale }) {
  const copy = COPY[locale];
  const created = formatCreated(workspace.createdAt, workspace.timezone, locale);
  return (
    <section className="crm-foundation">
      <section className="crm-foundation-card">
        <PageHeader eyebrow={copy.eyebrow} title={copy.title} subtitle={copy.subtitle} />
        <h2 className="crm-foundation-title">{copy.workspaceHeading}</h2>
        {!workspace.provisioned && <p className="crm-foundation-text">{copy.preparing}</p>}
        <dl className="crm-stack">
          <Row label={copy.owner} value={workspace.ownerName ?? copy.notRecorded} />
          <Row label={copy.email} value={workspace.ownerEmail ?? copy.notRecorded} />
          <Row label={copy.timezone} value={workspace.timezone} />
          <Row label={copy.language} value={workspace.locale === 'ar' ? copy.arabic : copy.english} />
          <Row label={copy.pageSize} value={formatCount(workspace.pageSize, locale)} />
          <Row label={copy.created} value={created ?? copy.notRecorded} />
        </dl>
        <p className="crm-foundation-text crm-foundation-accent">{copy.pending}</p>
        <p className="crm-foundation-text">
          <Link className="crm-foundation-accent" href="/solutions">
            {copy.openSolutions}
          </Link>
          {' · '}
          <Link className="crm-foundation-accent" href="/templates">
            {copy.openTemplates}
          </Link>
        </p>
      </section>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="crm-row">
      <dt className="crm-foundation-text">{label}</dt>
      <dd className="crm-foundation-text" dir="auto">
        {value}
      </dd>
    </div>
  );
}

/** Latin digits in both languages, so one table never shows two digit sets. */
function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB').format(value);
}

function formatCreated(iso: string | null, timezone: string, locale: Locale): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      dateStyle: 'medium',
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium' }).format(date);
  }
}

const COPY = {
  en: {
    eyebrow: 'Application 03',
    title: 'Solution Studio',
    subtitle: 'Problem-to-solution mapping and the foundation the product is built on.',
    workspaceHeading: 'This workspace',
    owner: 'Owner',
    email: 'Owner email',
    timezone: 'Timezone',
    language: 'Workspace language',
    pageSize: 'Rows per page',
    created: 'Created',
    arabic: 'Arabic',
    english: 'English',
    notRecorded: 'Not recorded yet',
    preparing: 'This workspace is created on its first write. Until then the values below come from your sign-in.',
    pending: 'The screens for this application are still served by the legacy application until they move here with parity.',
    openSolutions: 'Open solutions',
    openTemplates: 'Open solution templates',
  },
  ar: {
    eyebrow: 'التطبيق 03',
    title: 'ستوديو الحلول',
    subtitle: 'تحويل المشكلة إلى حل، والأساس اللي بيتبني عليه المنتج.',
    workspaceHeading: 'مساحة العمل',
    owner: 'المالك',
    email: 'بريد المالك',
    timezone: 'المنطقة الزمنية',
    language: 'لغة المساحة',
    pageSize: 'عدد الصفوف في الصفحة',
    created: 'تاريخ الإنشاء',
    arabic: 'العربية',
    english: 'الإنجليزية',
    notRecorded: 'لسه مش مسجّل',
    preparing: 'مساحة العمل بتتعمل مع أول كتابة فيها. لحد ما يحصل ده، القيم اللي تحت جاية من تسجيل الدخول.',
    pending: 'شاشات التطبيق ده لسه بتتقدم من التطبيق القديم لحد ما تتنقل هنا بنفس السلوك.',
    openSolutions: 'افتح الحلول',
    openTemplates: 'افتح قوالب الحلول',
  },
} as const;
