'use client';
import Link from 'next/link';
import { CheckCircle2, Clock, LayoutTemplate, Layers, PenLine } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { useHomeFigures, WorkspaceHome } from '@aqar/ui/workspace';
import { fetchSolutions } from '../solutions/solutionService';
import type { WorkspaceSummary } from '../workspace/workspaceService';

/**
 * The app's home, on the workspace it is signed in to.
 *
 * The copy is the app's own, so it lives here in both languages instead of in the shared i18n
 * dictionary: a shared key nobody else reads would be a second source for one screen's words.
 *
 * The layout is the shared `WorkspaceHome`: this file only says which figures, screens and facts
 * the application has.
 */
export function HomeView({ workspace, locale }: { workspace: WorkspaceSummary; locale: Locale }) {
  const copy = COPY[locale];
  const created = formatCreated(workspace.createdAt, workspace.timezone, locale);
  const solutions = useHomeFigures(fetchSolutions);
  const inStatus = (status?: string) =>
    solutions ? formatCount(solutions.filter((row) => !status || row.status === status).length, locale) : '—';
  return (
    <WorkspaceHome
      title={copy.title}
      subtitle={copy.subtitle}
      notice={workspace.provisioned ? null : copy.preparing}
      linkComponent={Link}
      summary={[
        { label: copy.allSolutions, value: inStatus(), icon: Layers },
        { label: copy.drafts, value: inStatus('draft'), icon: PenLine },
        { label: copy.inReview, value: inStatus('review'), icon: Clock, tone: 'info' },
        { label: copy.approved, value: inStatus('approved'), icon: CheckCircle2, tone: 'success' },
      ]}
      destinationsLabel={copy.screens}
      destinations={[
        { href: '/solutions', title: copy.openSolutions, description: copy.solutionsNote, icon: Layers },
        { href: '/templates', title: copy.openTemplates, description: copy.templatesNote, icon: LayoutTemplate },
      ]}
      facts={{
        title: copy.workspaceHeading,
        items: [
          { label: copy.owner, value: workspace.ownerName ?? copy.notRecorded },
          { label: copy.email, value: workspace.ownerEmail ?? copy.notRecorded },
          { label: copy.timezone, value: workspace.timezone },
          { label: copy.language, value: workspace.locale === 'ar' ? copy.arabic : copy.english },
          { label: copy.pageSize, value: formatCount(workspace.pageSize, locale) },
          { label: copy.created, value: created ?? copy.notRecorded },
        ],
      }}
    />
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
    screens: 'Screens',
    openSolutions: 'Solutions',
    solutionsNote: 'Briefs, requirements and risks.',
    openTemplates: 'Solution templates',
    templatesNote: 'The reusable shapes and their versions.',
    allSolutions: 'All solutions',
    drafts: 'Drafts',
    inReview: 'In review',
    approved: 'Approved',
  },
  ar: {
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
    screens: 'الشاشات',
    openSolutions: 'الحلول',
    solutionsNote: 'الموجزات والمتطلبات والمخاطر.',
    openTemplates: 'قوالب الحلول',
    templatesNote: 'الأشكال الجاهزة ونسخها.',
    allSolutions: 'كل الحلول',
    drafts: 'مسودات',
    inReview: 'قيد المراجعة',
    approved: 'معتمدة',
  },
} as const;
