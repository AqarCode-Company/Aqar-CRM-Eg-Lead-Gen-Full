'use client';
import { useState } from 'react';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { Button, Input, Select } from '@aqar/ui/primitives';
import type { BriefDetail, SolutionBrief } from '../briefs/briefService';

/**
 * The brief workspace: the solution brief, its requirements and its risks.
 *
 * One screen on purpose. A brief is a working document - the problem, the proposed solution, what is
 * in scope and what is not, whether it is feasible - and the requirements and risks under it are
 * edited in the same sitting. Opening a second route for a requirement would be a navigation the
 * work does not need.
 *
 * The screen owns no styling: the card, the stack and the rows are the shared primitives' classes,
 * and the fields are the shared controls.
 */
export function BriefsView({
  briefs,
  detail,
  locale,
  onOpenBrief,
  onCreateBrief,
  onAddRequirement,
  onAddRisk,
}: {
  briefs: SolutionBrief[];
  detail: BriefDetail | null;
  locale: Locale;
  onOpenBrief: (id: string) => void;
  onCreateBrief: (input: { title: string; problem: string }) => void;
  onAddRequirement: (input: { statement: string; kind: string; priority: string }) => void;
  onAddRisk: (input: { description: string; severity: string; mitigation: string }) => void;
}) {
  const copy = COPY[locale];
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [statement, setStatement] = useState('');
  const [kind, setKind] = useState('functional');
  const [priority, setPriority] = useState('should');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [mitigation, setMitigation] = useState('');

  return (
    <section className="crm-foundation">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        subtitle={copy.subtitle}
        meta={copy.count(briefs.length)}
      />

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.newBrief}</h2>
        <div className="crm-stack">
          <Input
            aria-label={copy.titleField}
            placeholder={copy.titleField}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Input
            aria-label={copy.problemField}
            placeholder={copy.problemField}
            value={problem}
            onChange={(event) => setProblem(event.target.value)}
          />
          <div className="crm-row">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                if (!title.trim()) return;
                onCreateBrief({ title: title.trim(), problem: problem.trim() });
                setTitle('');
                setProblem('');
              }}
            >
              {copy.create}
            </Button>
          </div>
        </div>
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.briefsHeading}</h2>
        {briefs.length === 0 ? (
          <p className="crm-foundation-text">{copy.noBriefs}</p>
        ) : (
          <ul className="crm-stack">
            {briefs.map((brief) => (
              <li className="crm-row" key={brief.id}>
                <span className="crm-foundation-text" dir="auto">
                  {brief.title}
                </span>
                <span className="crm-row">
                  <span className="crm-foundation-text">{brief.status}</span>
                  <Button type="button" variant="secondary" size="sm" onClick={() => onOpenBrief(brief.id)}>
                    {copy.open}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail && (
        <section className="crm-foundation-card">
          <h2 className="crm-foundation-title" dir="auto">
            {detail.brief.title}
          </h2>
          <dl className="crm-stack">
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.problem}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {detail.brief.problem || copy.notRecorded}
              </dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.feasibility}</dt>
              <dd className="crm-foundation-text">{detail.brief.feasibilityVerdict}</dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.scope}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {detail.brief.scopeIncluded || copy.notRecorded}
              </dd>
            </div>
          </dl>

          <h3 className="crm-foundation-title">{copy.requirements}</h3>
          {detail.requirements.length === 0 ? (
            <p className="crm-foundation-text">{copy.noRequirements}</p>
          ) : (
            <ul className="crm-stack">
              {detail.requirements.map((requirement) => (
                <li className="crm-row" key={requirement.id}>
                  <span className="crm-foundation-text" dir="auto">
                    {requirement.statement}
                  </span>
                  <span className="crm-foundation-text">
                    {requirement.kind} · {requirement.priority}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="crm-stack">
            <Input
              aria-label={copy.requirementField}
              placeholder={copy.requirementField}
              value={statement}
              onChange={(event) => setStatement(event.target.value)}
            />
            <div className="crm-row">
              <Select aria-label={copy.kindField} value={kind} onChange={(event) => setKind(event.target.value)}>
                <option value="functional">{copy.functional}</option>
                <option value="non_functional">{copy.nonFunctional}</option>
              </Select>
              <Select aria-label={copy.priorityField} value={priority} onChange={(event) => setPriority(event.target.value)}>
                <option value="must">must</option>
                <option value="should">should</option>
                <option value="could">could</option>
                <option value="wont">wont</option>
              </Select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!statement.trim()) return;
                  onAddRequirement({ statement: statement.trim(), kind, priority });
                  setStatement('');
                }}
              >
                {copy.addRequirement}
              </Button>
            </div>
          </div>

          <h3 className="crm-foundation-title">{copy.risks}</h3>
          {detail.risks.length === 0 ? (
            <p className="crm-foundation-text">{copy.noRisks}</p>
          ) : (
            <ul className="crm-stack">
              {detail.risks.map((risk) => (
                <li className="crm-row" key={risk.id}>
                  <span className="crm-foundation-text" dir="auto">
                    {risk.description}
                  </span>
                  <span className="crm-foundation-text">{risk.severity}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="crm-stack">
            <Input
              aria-label={copy.riskField}
              placeholder={copy.riskField}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <div className="crm-row">
              <Select aria-label={copy.severityField} value={severity} onChange={(event) => setSeverity(event.target.value)}>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </Select>
              <Input
                aria-label={copy.mitigationField}
                placeholder={copy.mitigationField}
                value={mitigation}
                onChange={(event) => setMitigation(event.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!description.trim()) return;
                  onAddRisk({ description: description.trim(), severity, mitigation: mitigation.trim() });
                  setDescription('');
                  setMitigation('');
                }}
              >
                {copy.addRisk}
              </Button>
            </div>
          </div>
        </section>
      )}
    </section>
  );
}

const COPY = {
  en: {
    eyebrow: 'Solution Studio',
    title: 'Solution briefs',
    subtitle: 'The problem, the proposed solution, what is in scope and whether it is feasible.',
    count: (total: number) => `${total} briefs`,
    newBrief: 'New brief',
    titleField: 'Brief title',
    problemField: 'The problem',
    create: 'Create brief',
    briefsHeading: 'Briefs',
    noBriefs: 'No brief yet. The first one starts above.',
    open: 'Open',
    problem: 'Problem',
    feasibility: 'Feasibility',
    scope: 'In scope',
    notRecorded: 'Not recorded yet',
    requirements: 'Requirements',
    noRequirements: 'No requirement recorded.',
    requirementField: 'Requirement',
    kindField: 'Requirement kind',
    priorityField: 'Requirement priority',
    functional: 'Functional',
    nonFunctional: 'Non-functional',
    addRequirement: 'Add requirement',
    risks: 'Risks',
    noRisks: 'No risk recorded.',
    riskField: 'Risk',
    severityField: 'Risk severity',
    mitigationField: 'Mitigation',
    addRisk: 'Add risk',
  },
  ar: {
    eyebrow: 'ستوديو الحلول',
    title: 'موجزات الحلول',
    subtitle: 'المشكلة، والحل المقترح، وإيه اللي داخل في النطاق، وهل الحل ممكن.',
    count: (total: number) => `${total} موجز`,
    newBrief: 'موجز جديد',
    titleField: 'عنوان الموجز',
    problemField: 'المشكلة',
    create: 'أنشئ الموجز',
    briefsHeading: 'الموجزات',
    noBriefs: 'مفيش موجز لسه. الأول بيبدأ من فوق.',
    open: 'افتح',
    problem: 'المشكلة',
    feasibility: 'الجدوى',
    scope: 'داخل النطاق',
    notRecorded: 'لسه مش مسجّل',
    requirements: 'المتطلبات',
    noRequirements: 'مفيش متطلب مسجّل.',
    requirementField: 'المتطلب',
    kindField: 'نوع المتطلب',
    priorityField: 'أولوية المتطلب',
    functional: 'وظيفي',
    nonFunctional: 'غير وظيفي',
    addRequirement: 'أضف متطلب',
    risks: 'المخاطر',
    noRisks: 'مفيش خطر مسجّل.',
    riskField: 'الخطر',
    severityField: 'شدة الخطر',
    mitigationField: 'التخفيف',
    addRisk: 'أضف خطر',
  },
} as const;
