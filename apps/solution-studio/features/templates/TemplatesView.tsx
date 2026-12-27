'use client';
import { useState } from 'react';
import { LayoutTemplate } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { matchesNormalizedQuery } from '@aqar/shared-utils';
import { Alert, Page } from '@aqar/ui/layout';
import { EmptyState, SearchInput, StatusText } from '@aqar/ui/primitives';
import { DataCard, FilterCard, RecordItem, RecordList } from '@aqar/ui/workspace';
import type { WorkflowTemplate } from '../workflow/workflowService';

/**
 * The workspace's solution templates.
 *
 * A template is the codified shape of a solution: its stages, its version history and which version
 * is published. This screen is the read side of that engine - the catalogue and its state - and it
 * says so plainly instead of implying that a solution can be authored here yet. The solutions
 * themselves are at `/solutions`; a template is the reusable shape they are built from, which is why
 * the two are separate screens.
 */
export function TemplatesView({ templates, locale }: { templates: WorkflowTemplate[]; locale: Locale }) {
  const copy = COPY[locale];
  const published = templates.filter((template) => template.versions.some((version) => version.status === 'published'));

  const [search, setSearch] = useState('');
  const shown = templates.filter((template) =>
    matchesNormalizedQuery([template.name, template.templateKey, template.description].join(' '), search),
  );

  return (
    <Page
      title={copy.title}
      subtitle={copy.subtitle}
      meta={templates.length > 0 ? copy.count(templates.length, published.length) : undefined}
    >
      <Alert tone="info">{copy.readOnly}</Alert>
      {templates.length > 0 && (
        <FilterCard search={<SearchInput value={search} onChange={setSearch} placeholder={copy.search} />} />
      )}
      <DataCard
        empty={shown.length === 0 ? <EmptyState icon={LayoutTemplate} headingLevel={2} title={templates.length === 0 ? copy.empty : copy.noMatch} /> : null}
      >
        <RecordList label={copy.title}>
          {shown.map((template) => (
            <RecordItem
              key={template.id}
              title={template.name}
              detail={
                <>
                  <span dir="auto">{template.description || copy.noDescription}</span> · <span dir="ltr">{template.templateKey}</span>
                </>
              }
              status={
                template.versions.length === 0 ? (
                  <StatusText>{copy.noVersions}</StatusText>
                ) : (
                  template.versions.map((version) => (
                    <StatusText key={version.versionNo} tone={version.status === 'published' ? 'success' : 'neutral'}>
                      {copy.versionLine(version.versionNo, version.status, version.publishedAt)}
                    </StatusText>
                  ))
                )
              }
            />
          ))}
        </RecordList>
      </DataCard>
    </Page>
  );
}

function formatDate(iso: string | null, locale: Locale): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium' }).format(date);
}

const STATUS_AR: Record<string, string> = { draft: 'مسودة', published: 'منشورة', retired: 'متوقفة' };

const COPY = {
  en: {
    title: 'Solution templates',
    subtitle: 'The solution shapes this workspace has defined, and which version of each is published.',
    count: (total: number, published: number) =>
      `${total} ${total === 1 ? 'template' : 'templates'} · ${published} published`,
    empty: 'This workspace has no solution templates yet. This screen lists them as soon as one exists.',
    noDescription: 'No description recorded.',
    search: 'Search by name or key',
    noMatch: 'No template matches this search.',
    noVersions: 'No version yet',
    versionLine: (versionNo: number, status: string, publishedAt: string | null) =>
      `v${versionNo} ${status}${publishedAt ? ` (${formatDate(publishedAt, 'en')})` : ''}`,
    readOnly: 'Read-only: this screen lists what exists. Creating, publishing and starting a workflow are not part of it yet.',
  },
  ar: {
    title: 'قوالب الحلول',
    subtitle: 'أشكال الحلول اللي مساحة العمل عرّفتها، وأنهي نسخة من كل واحد منشورة.',
    count: (total: number, published: number) => `${total} قالب · ${published} منشور`,
    empty: 'مفيش قوالب حلول في مساحة العمل دي لسه. الشاشة دي هتعرضها أول ما يبقى فيه واحد.',
    noDescription: 'مفيش وصف مسجّل.',
    search: 'ابحث بالاسم أو المفتاح',
    noMatch: 'مفيش قالب مطابق للبحث.',
    noVersions: 'لسه مفيش نسخة',
    versionLine: (versionNo: number, status: string, publishedAt: string | null) =>
      `v${versionNo} ${STATUS_AR[status] ?? status}${publishedAt ? ` (${formatDate(publishedAt, 'ar')})` : ''}`,
    readOnly: 'قراءة فقط: الشاشة بتعرض الموجود. إنشاء القوالب ونشرها وبدء الشغل منها لسه مش جزء من الشاشة دي.',
  },
} as const;
