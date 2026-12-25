'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { Button, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import {
  allowedStatusMoves,
  briefStatusLabel,
  feasibilityOptions,
  requirementKindLabel,
  requirementKindOptions,
  requirementPriorityLabel,
  requirementPriorityOptions,
  riskSeverityLabel,
  riskSeverityOptions,
  statusMoveLabel,
} from './solutionLabels';
import { SolutionVersionsPanel } from './SolutionVersionsPanel';
import { SolutionBlueprintPanel } from './SolutionBlueprintPanel';
import type { SolutionBrief, SolutionDetail } from './solutionService';

/** The brief's editable fields, as the form holds them. */
export interface BriefFields {
  title: string;
  problem: string;
  proposedSolution: string;
  scopeIncluded: string;
  scopeExcluded: string;
  feasibilityVerdict: string;
  feasibilityNotes: string;
}

const fieldsOf = (brief: SolutionBrief): BriefFields => ({
  title: brief.title,
  problem: brief.problem,
  proposedSolution: brief.proposedSolution,
  scopeIncluded: brief.scopeIncluded,
  scopeExcluded: brief.scopeExcluded,
  feasibilityVerdict: brief.feasibilityVerdict,
  feasibilityNotes: brief.feasibilityNotes,
});

/**
 * One solution: its brief, the requirements against it and the risks it carries.
 *
 * The brief is edited in place rather than behind a dialog, because every field on it is text the
 * author is still thinking about - the problem, the proposed solution, what is in and out of scope,
 * and whether it is feasible - and a modal that has to be reopened for each correction is the wrong
 * shape for that. The status moves are buttons for the moves the domain allows, so the screen cannot
 * offer a transition nobody defined.
 *
 * Requirements and risks are added, edited and removed here, and always shown as they come back from
 * the database. A removal asks once, inline, and says what will go: it is the one action on this
 * screen that cannot be taken back.
 */
export function SolutionDetailView({
  detail,
  locale,
  busy,
  savedAt,
  writeError,
  onSaveBrief,
  onMoveStatus,
  onAddRequirement,
  onUpdateRequirement,
  onDeleteRequirement,
  onAddRisk,
  onUpdateRisk,
  onDeleteRisk,
}: {
  detail: SolutionDetail;
  locale: Locale;
  busy: boolean;
  savedAt: string | null;
  writeError: string | null;
  onSaveBrief: (fields: BriefFields) => void;
  onMoveStatus: (status: string) => void;
  onAddRequirement: (input: { statement: string; kind: string; priority: string }) => void;
  onUpdateRequirement: (input: { id: string; statement: string; kind: string; priority: string }) => void;
  onDeleteRequirement: (id: string) => void;
  onAddRisk: (input: { description: string; severity: string; mitigation: string }) => void;
  onUpdateRisk: (input: { id: string; description: string; severity: string; mitigation: string }) => void;
  onDeleteRisk: (id: string) => void;
}) {
  const copy = COPY[locale];
  const { brief } = detail;
  const [form, setForm] = useState<BriefFields>(() => fieldsOf(brief));
  const [titleError, setTitleError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  // The form follows the stored brief, not the other way round. It is reseeded when a re-read
  // brings a brief that changed - a save of this form, or someone else's - and left alone when the
  // re-read only brought new requirements or risks, so unsaved text is not wiped by an unrelated
  // write.
  const seededFor = useRef(`${brief.id}:${brief.updatedAt}`);
  useEffect(() => {
    const key = `${brief.id}:${brief.updatedAt}`;
    if (seededFor.current === key) return;
    seededFor.current = key;
    setForm(fieldsOf(brief));
  }, [brief]);

  // One row is edited at a time, and one row waits for a confirmation at a time: two open forms on
  // one screen invite a save into the wrong row, and a delete is the one action here that cannot be
  // taken back.
  const [editingRequirement, setEditingRequirement] = useState<{ id: string; statement: string; kind: string; priority: string } | null>(null);
  const [confirmingRequirement, setConfirmingRequirement] = useState<string | null>(null);
  const [editingRisk, setEditingRisk] = useState<{ id: string; description: string; severity: string; mitigation: string } | null>(null);
  const [confirmingRisk, setConfirmingRisk] = useState<string | null>(null);
  const [statement, setStatement] = useState('');
  const [kind, setKind] = useState('functional');
  const [priority, setPriority] = useState('should');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [mitigation, setMitigation] = useState('');

  const set = (key: keyof BriefFields) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  const moves = allowedStatusMoves(brief.status);

  return (
    <section className="crm-foundation">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={brief.title}
        subtitle={copy.subtitle}
        meta={briefStatusLabel(brief.status, locale)}
      />
      <p className="crm-foundation-text">
        <Link className="crm-foundation-accent" href="/solutions">
          {copy.back}
        </Link>
      </p>

      {savedAt && (
        <p className="crm-foundation-text crm-foundation-accent" role="status">
          {copy.saved(savedAt)}
        </p>
      )}
      {writeError && (
        <p className="crm-foundation-text crm-foundation-accent" role="alert">
          {writeError}
        </p>
      )}

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.briefHeading}</h2>
        <div className="crm-stack">
          <FormField label={copy.titleField} required error={titleError}>
            <Input
              ref={titleRef}
              maxLength={200}
              aria-invalid={titleError ? true : undefined}
              value={form.title}
              onChange={(event) => {
                set('title')(event.target.value);
                if (titleError) setTitleError(null);
              }}
            />
          </FormField>
          <FormField label={copy.problemField}>
            <Textarea rows={3} maxLength={4000} value={form.problem} onChange={(event) => set('problem')(event.target.value)} />
          </FormField>
          <FormField label={copy.proposedField}>
            <Textarea
              rows={3}
              maxLength={4000}
              value={form.proposedSolution}
              onChange={(event) => set('proposedSolution')(event.target.value)}
            />
          </FormField>
          <FormField label={copy.scopeInField}>
            <Textarea
              rows={2}
              maxLength={4000}
              value={form.scopeIncluded}
              onChange={(event) => set('scopeIncluded')(event.target.value)}
            />
          </FormField>
          <FormField label={copy.scopeOutField}>
            <Textarea
              rows={2}
              maxLength={4000}
              value={form.scopeExcluded}
              onChange={(event) => set('scopeExcluded')(event.target.value)}
            />
          </FormField>
          <FormField label={copy.feasibilityField}>
            <Select value={form.feasibilityVerdict} onChange={(event) => set('feasibilityVerdict')(event.target.value)}>
              {feasibilityOptions(locale).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={copy.feasibilityNotesField}>
            <Textarea
              rows={2}
              maxLength={4000}
              value={form.feasibilityNotes}
              onChange={(event) => set('feasibilityNotes')(event.target.value)}
            />
          </FormField>
          <div className="crm-row">
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (!form.title.trim()) {
                  setTitleError(copy.titleRequired);
                  titleRef.current?.focus();
                  return;
                }
                onSaveBrief(form);
              }}
            >
              {copy.save}
            </Button>
          </div>
        </div>
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.statusHeading}</h2>
        <p className="crm-foundation-text">{copy.statusNow(briefStatusLabel(brief.status, locale))}</p>
        <div className="crm-row">
          {moves.map((next) => (
            <Button
              key={next}
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => onMoveStatus(next)}
            >
              {statusMoveLabel(brief.status, next, locale)}
            </Button>
          ))}
        </div>
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.requirementsHeading(detail.requirements.length)}</h2>
        {detail.requirements.length === 0 ? (
          <p className="crm-foundation-text">{copy.noRequirements}</p>
        ) : (
          <ul className="crm-stack">
            {detail.requirements.map((requirement) =>
              editingRequirement?.id === requirement.id ? (
                <li className="crm-stack" key={requirement.id}>
                  <FormField label={copy.requirementField}>
                    <Input
                      maxLength={500}
                      value={editingRequirement.statement}
                      onChange={(event) => setEditingRequirement({ ...editingRequirement, statement: event.target.value })}
                    />
                  </FormField>
                  <div className="crm-row">
                    <FormField label={copy.kindField}>
                      <Select
                        value={editingRequirement.kind}
                        onChange={(event) => setEditingRequirement({ ...editingRequirement, kind: event.target.value })}
                      >
                        {requirementKindOptions(locale).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField label={copy.priorityField}>
                      <Select
                        value={editingRequirement.priority}
                        onChange={(event) => setEditingRequirement({ ...editingRequirement, priority: event.target.value })}
                      >
                        {requirementPriorityOptions(locale).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (!editingRequirement.statement.trim()) return;
                        onUpdateRequirement({
                          id: editingRequirement.id,
                          statement: editingRequirement.statement.trim(),
                          kind: editingRequirement.kind,
                          priority: editingRequirement.priority,
                        });
                        setEditingRequirement(null);
                      }}
                    >
                      {copy.saveRequirement}
                    </Button>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setEditingRequirement(null)}>
                      {copy.cancel}
                    </Button>
                  </div>
                </li>
              ) : (
                <li className="crm-stack" key={requirement.id}>
                  <div className="crm-row">
                    <span className="crm-foundation-text" dir="auto">
                      {requirement.statement}
                    </span>
                    <span className="crm-foundation-text">
                      {requirementKindLabel(requirement.kind, locale)} ·{' '}
                      {requirementPriorityLabel(requirement.priority, locale)}
                    </span>
                  </div>
                  <div className="crm-row">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setEditingRequirement({
                          id: requirement.id,
                          statement: requirement.statement,
                          kind: requirement.kind,
                          priority: requirement.priority,
                        })
                      }
                    >
                      {copy.edit}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmingRequirement(requirement.id)}
                    >
                      {copy.remove}
                    </Button>
                  </div>
                  {confirmingRequirement === requirement.id && (
                    <div className="crm-row">
                      <span className="crm-foundation-text">{copy.confirmRemoveRequirement}</span>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          onDeleteRequirement(requirement.id);
                          setConfirmingRequirement(null);
                        }}
                      >
                        {copy.remove}
                      </Button>
                      <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmingRequirement(null)}>
                        {copy.cancel}
                      </Button>
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
        )}
        <div className="crm-stack">
          <FormField label={copy.requirementField}>
            <Input maxLength={500} value={statement} onChange={(event) => setStatement(event.target.value)} />
          </FormField>
          <div className="crm-row">
            <FormField label={copy.kindField}>
              <Select value={kind} onChange={(event) => setKind(event.target.value)}>
                {requirementKindOptions(locale).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={copy.priorityField}>
              <Select value={priority} onChange={(event) => setPriority(event.target.value)}>
                {requirementPriorityOptions(locale).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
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
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.risksHeading(detail.risks.length)}</h2>
        {detail.risks.length === 0 ? (
          <p className="crm-foundation-text">{copy.noRisks}</p>
        ) : (
          <ul className="crm-stack">
            {detail.risks.map((risk) =>
              editingRisk?.id === risk.id ? (
                <li className="crm-stack" key={risk.id}>
                  <FormField label={copy.riskField}>
                    <Input
                      maxLength={500}
                      value={editingRisk.description}
                      onChange={(event) => setEditingRisk({ ...editingRisk, description: event.target.value })}
                    />
                  </FormField>
                  <div className="crm-row">
                    <FormField label={copy.severityField}>
                      <Select
                        value={editingRisk.severity}
                        onChange={(event) => setEditingRisk({ ...editingRisk, severity: event.target.value })}
                      >
                        {riskSeverityOptions(locale).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField label={copy.mitigationField}>
                      <Input
                        maxLength={1000}
                        value={editingRisk.mitigation}
                        onChange={(event) => setEditingRisk({ ...editingRisk, mitigation: event.target.value })}
                      />
                    </FormField>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (!editingRisk.description.trim()) return;
                        onUpdateRisk({
                          id: editingRisk.id,
                          description: editingRisk.description.trim(),
                          severity: editingRisk.severity,
                          mitigation: editingRisk.mitigation.trim(),
                        });
                        setEditingRisk(null);
                      }}
                    >
                      {copy.saveRisk}
                    </Button>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setEditingRisk(null)}>
                      {copy.cancel}
                    </Button>
                  </div>
                </li>
              ) : (
                <li className="crm-stack" key={risk.id}>
                  <div className="crm-row">
                    <span className="crm-foundation-text" dir="auto">
                      {risk.description}
                    </span>
                    <span className="crm-foundation-text">
                      {copy.severityLabel(riskSeverityLabel(risk.severity, locale))}
                      {risk.mitigation ? ` · ${copy.mitigationLabel(risk.mitigation)}` : ''}
                    </span>
                  </div>
                  <div className="crm-row">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setEditingRisk({
                          id: risk.id,
                          description: risk.description,
                          severity: risk.severity,
                          mitigation: risk.mitigation,
                        })
                      }
                    >
                      {copy.edit}
                    </Button>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmingRisk(risk.id)}>
                      {copy.remove}
                    </Button>
                  </div>
                  {confirmingRisk === risk.id && (
                    <div className="crm-row">
                      <span className="crm-foundation-text">{copy.confirmRemoveRisk}</span>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          onDeleteRisk(risk.id);
                          setConfirmingRisk(null);
                        }}
                      >
                        {copy.remove}
                      </Button>
                      <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmingRisk(null)}>
                        {copy.cancel}
                      </Button>
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
        )}
        <div className="crm-stack">
          <FormField label={copy.riskField}>
            <Input maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} />
          </FormField>
          <div className="crm-row">
            <FormField label={copy.severityField}>
              <Select value={severity} onChange={(event) => setSeverity(event.target.value)}>
                {riskSeverityOptions(locale).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={copy.mitigationField}>
              <Input maxLength={1000} value={mitigation} onChange={(event) => setMitigation(event.target.value)} />
            </FormField>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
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

      <SolutionVersionsPanel key={brief.id} briefId={brief.id} locale={locale} />
      <SolutionBlueprintPanel key={brief.id} briefId={brief.id} locale={locale} />
    </section>
  );
}

const COPY = {
  en: {
    eyebrow: 'Solution Studio',
    title: 'Solution',
    subtitle: 'The brief, the requirements against it and the risks it carries.',
    back: 'All solutions',
    saved: (at: string) => `Saved at ${at}`,
    briefHeading: 'The brief',
    titleField: 'Title',
    titleRequired: 'A solution title is required.',
    problemField: 'The problem',
    proposedField: 'Proposed solution',
    scopeInField: 'In scope',
    scopeOutField: 'Out of scope',
    feasibilityField: 'Feasibility',
    feasibilityNotesField: 'Feasibility notes',
    save: 'Save the brief',
    statusHeading: 'Status',
    statusNow: (label: string) => `This solution is ${label.toLowerCase()}.`,
    requirementsHeading: (count: number) => `Requirements (${count})`,
    noRequirements: 'No requirement recorded yet.',
    requirementField: 'Requirement',
    kindField: 'Requirement kind',
    priorityField: 'Priority',
    addRequirement: 'Add requirement',
    risksHeading: (count: number) => `Risks (${count})`,
    noRisks: 'No risk recorded yet.',
    riskField: 'Risk',
    severityField: 'Severity',
    mitigationField: 'Mitigation',
    mitigationLabel: (value: string) => `Mitigation: ${value}`,
    severityLabel: (value: string) => `Severity: ${value}`,
    addRisk: 'Add risk',
    edit: 'Edit',
    remove: 'Remove',
    cancel: 'Cancel',
    saveRequirement: 'Save requirement',
    saveRisk: 'Save risk',
    confirmRemoveRequirement: 'Remove this requirement?',
    confirmRemoveRisk: 'Remove this risk?',
  },
  ar: {
    eyebrow: 'ستوديو الحلول',
    title: 'حل',
    subtitle: 'الموجز، والمتطلبات اللي عليه، والمخاطر اللي حواليه.',
    back: 'كل الحلول',
    saved: (at: string) => `اتحفظ الساعة ${at}`,
    briefHeading: 'الموجز',
    titleField: 'العنوان',
    titleRequired: 'عنوان الحل مطلوب.',
    problemField: 'المشكلة',
    proposedField: 'الحل المقترح',
    scopeInField: 'داخل النطاق',
    scopeOutField: 'برّا النطاق',
    feasibilityField: 'الجدوى',
    feasibilityNotesField: 'ملاحظات الجدوى',
    save: 'احفظ الموجز',
    statusHeading: 'الحالة',
    statusNow: (label: string) => `الحل حاليًا: ${label}.`,
    requirementsHeading: (count: number) => `المتطلبات (${count})`,
    noRequirements: 'مفيش متطلب مسجّل لسه.',
    requirementField: 'المتطلب',
    kindField: 'نوع المتطلب',
    priorityField: 'الأولوية',
    addRequirement: 'أضف متطلب',
    risksHeading: (count: number) => `المخاطر (${count})`,
    noRisks: 'مفيش خطر مسجّل لسه.',
    riskField: 'الخطر',
    severityField: 'الشدة',
    mitigationField: 'التخفيف',
    mitigationLabel: (value: string) => `التخفيف: ${value}`,
    severityLabel: (value: string) => `الشدة: ${value}`,
    addRisk: 'أضف خطر',
    edit: 'عدّل',
    remove: 'احذف',
    cancel: 'إلغاء',
    saveRequirement: 'احفظ المتطلب',
    saveRisk: 'احفظ الخطر',
    confirmRemoveRequirement: 'تحذف المتطلب ده؟',
    confirmRemoveRisk: 'تحذف الخطر ده؟',
  },
} as const;
