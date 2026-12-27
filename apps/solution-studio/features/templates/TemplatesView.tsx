'use client';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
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

  return (
    <section className="crm-foundation">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        subtitle={copy.subtitle}
        meta={templates.length > 0 ? copy.count(templates.length, published.length) : undefined}
      />
      {templates.length === 0 ? (
        <section className="crm-foundation-card">
          <p className="crm-foundation-text">{copy.empty}</p>
        </section>
      ) : (
        <ul className="crm-stack">
          {templates.map((template) => (
            <li className="crm-foundation-card" key={template.id}>
              <h2 className="crm-foundation-title">{template.name}</h2>
              <p className="crm-foundation-text" dir="auto">
                {template.description || copy.noDescription}
              </p>
              <dl className="crm-stack">
                <div className="crm-row">
                  <dt className="crm-foundation-text">{copy.key}</dt>
                  <dd className="crm-foundation-text" dir="ltr">
                    {template.templateKey}
                  </dd>
                </div>
                <div className="crm-row">
                  <dt className="crm-foundation-text">{copy.versions}</dt>
                  <dd className="crm-foundation-text">
                    {template.versions.length === 0
                      ? copy.noVersions
                      : template.versions
                          .map((version) => copy.versionLine(version.versionNo, version.status, version.publishedAt))
                          .join(' · ')}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <p className="crm-foundation-text crm-foundation-accent">{copy.readOnly}</p>
    </section>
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
    eyebrow: 'Solution Studio',
    title: 'Solution templates',
    subtitle: 'The solution shapes this workspace has defined, and which version of each is published.',
    count: (total: number, published: number) =>
      `${total} ${total === 1 ? 'template' : 'templates'} · ${published} published`,
    empty: 'This workspace has no solution templates yet. This screen lists them as soon as one exists.',
    noDescription: 'No description recorded.',
    key: 'Key',
    versions: 'Versions',
    noVersions: 'No version yet',
    versionLine: (versionNo: number, status: string, publishedAt: string | null) =>
      `v${versionNo} ${status}${publishedAt ? ` (${formatDate(publishedAt, 'en')})` : ''}`,
    readOnly: 'Read-only: this screen lists what exists. Creating, publishing and starting a workflow are not part of it yet.',
  },
  ar: {
    eyebrow: 'ستوديو الحلول',
    title: 'قوالب الحلول',
    subtitle: 'أشكال الحلول اللي مساحة العمل عرّفتها، وأنهي نسخة من كل واحد منشورة.',
    count: (total: number, published: number) => `${total} قالب · ${published} منشور`,
    empty: 'مفيش قوالب حلول في مساحة العمل دي لسه. الشاشة دي هتعرضها أول ما يبقى فيه واحد.',
    noDescription: 'مفيش وصف مسجّل.',
    key: 'المفتاح',
    versions: 'النسخ',
    noVersions: 'لسه مفيش نسخة',
    versionLine: (versionNo: number, status: string, publishedAt: string | null) =>
      `v${versionNo} ${STATUS_AR[status] ?? status}${publishedAt ? ` (${formatDate(publishedAt, 'ar')})` : ''}`,
    readOnly: 'قراءة فقط: الشاشة بتعرض الموجود. إنشاء القوالب ونشرها وبدء الشغل منها لسه مش جزء من الشاشة دي.',
  },
} as const;
