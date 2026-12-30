'use client';
import Link from 'next/link';
import { SolutionResearchLinks } from './SolutionResearchLinks';
import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { IconButton } from '@aqar/ui/controls';
import { Alert, FormGrid, Page } from '@aqar/ui/layout';
import {
  Button,
  ConfirmationDialog,
  FormField,
  Input,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { DataCard, FactsGrid, FormDialog, RecordItem, RecordList, SectionCard, SplitLayout } from '@aqar/ui/workspace';
import {
  allowedStatusMoves,
  briefStatusLabel,
  briefStatusTone,
  feasibilityOptions,
  requirementKindLabel,
  requirementKindOptions,
  requirementPriorityLabel,
  requirementPriorityOptions,
  riskSeverityLabel,
  riskSeverityOptions,
  riskSeverityTone,
  statusMoveLabel,
} from './solutionLabels';
import { SolutionVersionsPanel } from './SolutionVersionsPanel';
import { SolutionBlueprintPanel } from './SolutionBlueprintPanel';
import { SolutionHandoffPanel } from './SolutionHandoffPanel';
import {
  fetchMarketSystems,
  type MarketSystemOption,
  type SolutionBrief,
  type SolutionDetail,
  type SolutionRequirement,
  type SolutionRisk,
} from './solutionService';

/** The brief's editable fields, as the form holds them. */
export interface BriefFields {
  title: string;
  problem: string;
  proposedSolution: string;
  scopeIncluded: string;
  scopeExcluded: string;
  feasibilityVerdict: string;
  feasibilityNotes: string;
  /** The market system this solution builds; empty for none (BR-72). */
  systemId: string;
}

const fieldsOf = (brief: SolutionBrief): BriefFields => ({
  title: brief.title,
  problem: brief.problem,
  proposedSolution: brief.proposedSolution,
  scopeIncluded: brief.scopeIncluded,
  scopeExcluded: brief.scopeExcluded,
  feasibilityVerdict: brief.feasibilityVerdict,
  feasibilityNotes: brief.feasibilityNotes,
  systemId: brief.system?.id ?? '',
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
 * Requirements and risks are short records, so each is added and edited in a dialog and the page
 * stays a page about the solution. They are always shown as they come back from the database, and a
 * removal asks first: it is the one action on this screen that cannot be taken back.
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
  onAddRequirement: (input: { statement: string; kind: string; priority: string }) => Promise<void>;
  onUpdateRequirement: (input: { id: string; statement: string; kind: string; priority: string }) => Promise<void>;
  onDeleteRequirement: (id: string) => void;
  onAddRisk: (input: { description: string; severity: string; mitigation: string }) => Promise<void>;
  onUpdateRisk: (input: { id: string; description: string; severity: string; mitigation: string }) => Promise<void>;
  onDeleteRisk: (id: string) => void;
}) {
  const copy = COPY[locale];
  const { brief } = detail;
  const [form, setForm] = useState<BriefFields>(() => fieldsOf(brief));
  const [titleError, setTitleError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  // The systems the brief can build. A failed read leaves the stored link on the list, so a save
  // can never drop it by accident; only the choice of "none" removes it.
  const [systems, setSystems] = useState<MarketSystemOption[] | null>(null);
  useEffect(() => {
    let live = true;
    fetchMarketSystems().then(
      (rows) => live && setSystems(rows),
      () => live && setSystems([]),
    );
    return () => {
      live = false;
    };
  }, []);
  const systemName = (system: MarketSystemOption) => (locale === 'ar' ? system.nameAr : system.nameEn) || system.nameEn;
  const systemOptions =
    brief.system && !(systems ?? []).some((row) => row.id === brief.system?.id)
      ? [brief.system, ...(systems ?? [])]
      : (systems ?? []);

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

  // One record is open at a time: `new` starts one, a record edits it.
  const [requirement, setRequirement] = useState<SolutionRequirement | 'new' | null>(null);
  const [risk, setRisk] = useState<SolutionRisk | 'new' | null>(null);
  const [removing, setRemoving] = useState<{ on: 'requirement' | 'risk'; id: string; text: string } | null>(null);

  const set = (key: keyof BriefFields) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  const moves = allowedStatusMoves(brief.status);

  const recordActions = (record: SolutionRequirement | SolutionRisk, text: string, on: 'requirement' | 'risk', edit: () => void) => (
    <span className="crm-row" data-wrap="false" data-space="tight">
      <IconButton label={`${copy.edit}: ${text}`} size="sm" onClick={edit}>
        <Pencil className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton label={`${copy.remove}: ${text}`} size="sm" onClick={() => setRemoving({ on, id: record.id, text })}>
        <Trash2 className="size-4" aria-hidden="true" />
      </IconButton>
    </span>
  );

  return (
    <Page
      title={brief.title}
      subtitle={copy.subtitle}
      back={{ label: copy.back, href: '/solutions', linkComponent: Link }}
      badge={<StatusText tone={briefStatusTone(brief.status)}>{briefStatusLabel(brief.status, locale)}</StatusText>}
      actions={moves.map((next) => (
        <Button key={next} type="button" variant="secondary" size="sm" disabled={busy} onClick={() => onMoveStatus(next)}>
          {statusMoveLabel(brief.status, next, locale)}
        </Button>
      ))}
    >
      {savedAt && <Alert tone="success">{copy.saved(savedAt)}</Alert>}
      {writeError && <Alert tone="error">{writeError}</Alert>}
      <SolutionResearchLinks key={`research-${brief.id}`} briefId={brief.id} locale={locale} />

      <SplitLayout
        main={
          <SectionCard title={copy.briefHeading}>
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
            <FormGrid>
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
              <FormField label={copy.systemField} hint={copy.systemHint}>
            <Select value={form.systemId} onChange={(event) => set('systemId')(event.target.value)}>
              <option value="">{copy.noSystem}</option>
              {systemOptions.map((system) => (
                <option key={system.id} value={system.id}>
                  {systemName(system)}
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
            </FormGrid>
            <div className="crm-row" data-justify="end">
              <Button
                type="button"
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
          </SectionCard>
        }
        aside={
          <>
            <SectionCard title={copy.statusHeading} description={copy.statusNow(briefStatusLabel(brief.status, locale))}>
              <FactsGrid
                items={[
                  { label: copy.created, value: formatDay(brief.createdAt, locale) },
                  { label: copy.updated, value: formatDay(brief.updatedAt, locale) },
                  {
                    label: copy.systemField,
                    value: brief.system ? (
                      <a href={`${DEFAULT_APP_URLS['market-research']}/systems`}>
                        {systemName(brief.system)}
                      </a>
                    ) : (
                      copy.noSystem
                    ),
                  },
                ]}
              />
            </SectionCard>
            <DataCard
              title={copy.requirementsHeading}
              count={detail.requirements.length}
              actions={
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setRequirement('new')}>
                  <Plus className="size-4" aria-hidden="true" />
                  {copy.addRequirement}
                </Button>
              }
              empty={detail.requirements.length === 0 ? <p className="crm-card-heading-note">{copy.noRequirements}</p> : null}
            >
              <RecordList label={copy.requirementsHeading}>
                {detail.requirements.map((row) => (
                  <RecordItem
                    key={row.id}
                    title={<span dir="auto">{row.statement}</span>}
                    detail={`${requirementKindLabel(row.kind, locale)} · ${requirementPriorityLabel(row.priority, locale)}`}
                    actions={recordActions(row, row.statement, 'requirement', () => setRequirement(row))}
                  />
                ))}
              </RecordList>
            </DataCard>
            <DataCard
              title={copy.risksHeading}
              count={detail.risks.length}
              actions={
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setRisk('new')}>
                  <Plus className="size-4" aria-hidden="true" />
                  {copy.addRisk}
                </Button>
              }
              empty={detail.risks.length === 0 ? <p className="crm-card-heading-note">{copy.noRisks}</p> : null}
            >
              <RecordList label={copy.risksHeading}>
                {detail.risks.map((row) => (
                  <RecordItem
                    key={row.id}
                    title={<span dir="auto">{row.description}</span>}
                    detail={
                      <>
                        <StatusText tone={riskSeverityTone(row.severity)}>
                          {copy.severityLabel(riskSeverityLabel(row.severity, locale))}
                        </StatusText>
                        {row.mitigation && <span dir="auto">{` · ${copy.mitigationLabel(row.mitigation)}`}</span>}
                      </>
                    }
                    actions={recordActions(row, row.description, 'risk', () => setRisk(row))}
                  />
                ))}
              </RecordList>
            </DataCard>
          </>
        }
      />

      <SolutionVersionsPanel key={`versions-${brief.id}`} briefId={brief.id} locale={locale} />
      <SolutionBlueprintPanel key={`blueprint-${brief.id}`} briefId={brief.id} locale={locale} />
      <SolutionHandoffPanel key={`handoff-${brief.id}`} briefId={brief.id} locale={locale} />

      {requirement && (
        <RequirementDialog
          locale={locale}
          requirement={requirement === 'new' ? null : requirement}
          onClose={() => setRequirement(null)}
          onSave={(input) => (requirement === 'new' ? onAddRequirement(input) : onUpdateRequirement({ id: requirement.id, ...input }))}
        />
      )}
      {risk && (
        <RiskDialog
          locale={locale}
          risk={risk === 'new' ? null : risk}
          onClose={() => setRisk(null)}
          onSave={(input) => (risk === 'new' ? onAddRisk(input) : onUpdateRisk({ id: risk.id, ...input }))}
        />
      )}
      <ConfirmationDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={removing?.on === 'risk' ? copy.confirmRemoveRisk : copy.confirmRemoveRequirement}
        description={removing?.text ?? ''}
        confirmLabel={copy.remove}
        cancelLabel={copy.cancel}
        onConfirm={() => {
          if (removing?.on === 'risk') onDeleteRisk(removing.id);
          else if (removing) onDeleteRequirement(removing.id);
          setRemoving(null);
        }}
      />
    </Page>
  );
}

function RequirementDialog({
  locale,
  requirement,
  onClose,
  onSave,
}: {
  locale: Locale;
  requirement: SolutionRequirement | null;
  onClose: () => void;
  onSave: (input: { statement: string; kind: string; priority: string }) => Promise<void>;
}) {
  const copy = COPY[locale];
  const [statement, setStatement] = useState(requirement?.statement ?? '');
  const [kind, setKind] = useState(requirement?.kind ?? 'functional');
  const [priority, setPriority] = useState(requirement?.priority ?? 'should');
  return (
    <FormDialog
      open
      onClose={onClose}
      title={requirement ? copy.editRequirement : copy.addRequirement}
      submitLabel={copy.saveRequirement}
      onSubmit={() => onSave({ statement: statement.trim(), kind, priority })}
    >
      <FormField label={copy.requirementField} required>
        <Input required autoFocus maxLength={500} value={statement} onChange={(event) => setStatement(event.target.value)} />
      </FormField>
      <FormGrid>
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
      </FormGrid>
    </FormDialog>
  );
}

function RiskDialog({
  locale,
  risk,
  onClose,
  onSave,
}: {
  locale: Locale;
  risk: SolutionRisk | null;
  onClose: () => void;
  onSave: (input: { description: string; severity: string; mitigation: string }) => Promise<void>;
}) {
  const copy = COPY[locale];
  const [description, setDescription] = useState(risk?.description ?? '');
  const [severity, setSeverity] = useState(risk?.severity ?? 'medium');
  const [mitigation, setMitigation] = useState(risk?.mitigation ?? '');
  return (
    <FormDialog
      open
      onClose={onClose}
      title={risk ? copy.editRisk : copy.addRisk}
      submitLabel={copy.saveRisk}
      onSubmit={() => onSave({ description: description.trim(), severity, mitigation: mitigation.trim() })}
    >
      <FormField label={copy.riskField} required>
        <Input required autoFocus maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} />
      </FormField>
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
        <Textarea rows={3} maxLength={1000} value={mitigation} onChange={(event) => setMitigation(event.target.value)} />
      </FormField>
    </FormDialog>
  );
}

function formatDay(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium' }).format(date);
}

const COPY = {
  en: {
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
    systemField: 'The system it builds',
    systemHint: 'A system from the market map, so the solution is counted against the market that needs it.',
    noSystem: 'Not tied to a system',
    save: 'Save the brief',
    statusHeading: 'Status',
    statusNow: (label: string) => `This solution is ${label.toLowerCase()}.`,
    requirementsHeading: 'Requirements',
    noRequirements: 'No requirement recorded yet.',
    requirementField: 'Requirement',
    kindField: 'Requirement kind',
    priorityField: 'Priority',
    addRequirement: 'Add requirement',
    risksHeading: 'Risks',
    noRisks: 'No risk recorded yet.',
    riskField: 'Risk',
    severityField: 'Severity',
    mitigationField: 'Mitigation',
    mitigationLabel: (value: string) => `Mitigation: ${value}`,
    severityLabel: (value: string) => `Severity: ${value}`,
    addRisk: 'Add risk',
    editRequirement: 'Edit requirement',
    editRisk: 'Edit risk',
    created: 'Created',
    updated: 'Last update',
    edit: 'Edit',
    remove: 'Remove',
    cancel: 'Cancel',
    saveRequirement: 'Save requirement',
    saveRisk: 'Save risk',
    confirmRemoveRequirement: 'Remove this requirement?',
    confirmRemoveRisk: 'Remove this risk?',
  },
  ar: {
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
    systemField: 'النظام اللي بيبنيه',
    systemHint: 'نظام من خريطة السوق، عشان الحل يتحسب على السوق اللي محتاجه.',
    noSystem: 'مش مربوط بنظام',
    save: 'احفظ الموجز',
    statusHeading: 'الحالة',
    statusNow: (label: string) => `الحل حاليًا: ${label}.`,
    requirementsHeading: 'المتطلبات',
    noRequirements: 'مفيش متطلب مسجّل لسه.',
    requirementField: 'المتطلب',
    kindField: 'نوع المتطلب',
    priorityField: 'الأولوية',
    addRequirement: 'أضف متطلب',
    risksHeading: 'المخاطر',
    noRisks: 'مفيش خطر مسجّل لسه.',
    riskField: 'الخطر',
    severityField: 'الشدة',
    mitigationField: 'التخفيف',
    mitigationLabel: (value: string) => `التخفيف: ${value}`,
    severityLabel: (value: string) => `الشدة: ${value}`,
    addRisk: 'أضف خطر',
    editRequirement: 'عدّل المتطلب',
    editRisk: 'عدّل الخطر',
    created: 'اتعمل',
    updated: 'آخر تحديث',
    edit: 'عدّل',
    remove: 'احذف',
    cancel: 'إلغاء',
    saveRequirement: 'احفظ المتطلب',
    saveRisk: 'احفظ الخطر',
    confirmRemoveRequirement: 'تحذف المتطلب ده؟',
    confirmRemoveRisk: 'تحذف الخطر ده؟',
  },
} as const;
