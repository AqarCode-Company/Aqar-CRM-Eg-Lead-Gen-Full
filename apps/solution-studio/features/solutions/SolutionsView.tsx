'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { Button, FormField, Input, Textarea } from '@aqar/ui/primitives';
import { briefStatusLabel } from './solutionLabels';
import type { SolutionSummary } from './solutionService';

/**
 * The workspace's solutions: what exists, and the form that starts a new one.
 *
 * One solution is opened at `/solutions/[id]`, which is where its brief, its requirements and its
 * risks are edited. The link is a real URL rather than a state change, so a solution can be sent to
 * a colleague, bookmarked, and reloaded without the list having to be walked again.
 *
 * The screen owns no styling: the card, the stack and the row are the shared primitives' classes
 * and the fields are the shared controls.
 */
export function SolutionsView({
  solutions,
  locale,
  onCreate,
}: {
  solutions: SolutionSummary[];
  locale: Locale;
  onCreate: (input: { title: string; problem: string }) => void;
}) {
  const copy = COPY[locale];
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  return (
    <section className="crm-foundation">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        subtitle={copy.subtitle}
        meta={copy.count(solutions.length)}
      />

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.newSolution}</h2>
        <div className="crm-stack">
          <FormField label={copy.titleField} required error={titleError}>
            <Input
              ref={titleRef}
              maxLength={200}
              aria-invalid={titleError ? true : undefined}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (titleError) setTitleError(null);
              }}
            />
          </FormField>
          <FormField label={copy.problemField}>
            <Textarea
              rows={2}
              maxLength={4000}
              value={problem}
              onChange={(event) => setProblem(event.target.value)}
            />
          </FormField>
          <div className="crm-row">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                // Say it where the reader is, and put the cursor where the fix is.
                if (!title.trim()) {
                  setTitleError(copy.titleRequired);
                  titleRef.current?.focus();
                  return;
                }
                onCreate({ title: title.trim(), problem: problem.trim() });
                setTitle('');
                setProblem('');
                setTitleError(null);
              }}
            >
              {copy.create}
            </Button>
          </div>
        </div>
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.heading}</h2>
        {solutions.length === 0 ? (
          <p className="crm-foundation-text">{copy.empty}</p>
        ) : (
          <ul className="crm-stack">
            {solutions.map((solution) => (
              <li className="crm-row" key={solution.id}>
                <span className="crm-stack">
                  <Link className="crm-foundation-accent" href={`/solutions/${solution.id}`} dir="auto">
                    {solution.title}
                  </Link>
                  <span className="crm-foundation-text">
                    {copy.counts(solution.requirementCount ?? 0, solution.riskCount ?? 0)}
                  </span>
                </span>
                <span className="crm-foundation-text">{briefStatusLabel(solution.status, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

const COPY = {
  en: {
    eyebrow: 'Solution Studio',
    title: 'Solutions',
    subtitle: 'Each solution carries its brief, its requirements and its risks.',
    count: (total: number) => `${total} solutions`,
    newSolution: 'New solution',
    titleField: 'Solution title',
    titleRequired: 'A solution title is required.',
    problemField: 'The problem it answers',
    create: 'Create solution',
    heading: 'Solutions in this workspace',
    empty: 'No solution yet. The first one starts above.',
    counts: (requirements: number, risks: number) =>
      `${requirements} ${requirements === 1 ? 'requirement' : 'requirements'} · ${risks} ${risks === 1 ? 'risk' : 'risks'}`,
  },
  ar: {
    eyebrow: 'ستوديو الحلول',
    title: 'الحلول',
    subtitle: 'كل حل بموجزه ومتطلباته ومخاطره في شاشة واحدة.',
    count: (total: number) => `${total} حل`,
    newSolution: 'حل جديد',
    titleField: 'عنوان الحل',
    titleRequired: 'عنوان الحل مطلوب.',
    problemField: 'المشكلة اللي بيحلها',
    create: 'أنشئ الحل',
    heading: 'الحلول في مساحة العمل',
    empty: 'مفيش حل لسه. الأول بيبدأ من فوق.',
    counts: (requirements: number, risks: number) => `${requirements} متطلب · ${risks} خطر`,
  },
} as const;
