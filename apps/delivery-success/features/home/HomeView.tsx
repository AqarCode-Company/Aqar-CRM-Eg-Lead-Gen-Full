'use client';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, FolderKanban, PlayCircle } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { useHomeFigures, WorkspaceHome } from '@aqar/ui/workspace';
import { fetchProjects, type DeliveryProject } from '../projects/projectService';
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
  const projects = useHomeFigures(fetchProjects);
  const count = (keep: (project: DeliveryProject) => boolean) =>
    projects ? formatCount(projects.filter(keep).length, locale) : '—';
  return (
    <WorkspaceHome
      title={copy.title}
      subtitle={copy.subtitle}
      notice={workspace.provisioned ? null : copy.preparing}
      linkComponent={Link}
      summary={[
        { label: copy.allProjects, value: count(() => true), icon: FolderKanban },
        { label: copy.inProgress, value: count((row) => row.status === 'in_progress'), icon: PlayCircle, tone: 'info' },
        { label: copy.atRisk, value: count((row) => row.health === 'amber' || row.health === 'red'), icon: AlertTriangle, tone: 'warning' },
        { label: copy.delivered, value: count((row) => row.status === 'delivered'), icon: CheckCircle2, tone: 'success' },
      ]}
      destinationsLabel={copy.screens}
      destinations={[
        { href: '/projects', title: copy.openProjects, description: copy.projectsNote, icon: FolderKanban },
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
    title: 'Delivery & Success',
    subtitle: 'Onboarding, delivery and customer success for every client project.',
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
    openProjects: 'Delivery projects',
    projectsNote: 'Milestones, deliverables, onboarding and documents.',
    allProjects: 'All projects',
    inProgress: 'In progress',
    atRisk: 'At risk',
    delivered: 'Delivered',
  },
  ar: {
    title: 'التسليم والنجاح',
    subtitle: 'التأهيل والتسليم ونجاح العميل في كل مشروع.',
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
    openProjects: 'مشاريع التسليم',
    projectsNote: 'المراحل والمخرجات وتجهيز العميل والمستندات.',
    allProjects: 'كل المشاريع',
    inProgress: 'جارية',
    atRisk: 'في خطر',
    delivered: 'اتسلّمت',
  },
} as const;
