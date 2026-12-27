'use client';
import { useState } from 'react';
import type { Locale } from '@aqar/i18n';
import { formatDateOnly } from '@aqar/ui/formatting';
import { FormGrid } from '@aqar/ui/layout';
import { SectionCard } from '@aqar/ui/workspace';
import { Button, DatePicker, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import { projectHealthOptions, projectStatusOptions } from './projectLabels';
import type { DeliveryProject, ProjectPatch } from './projectService';

/** The calendar day of a stored date. The API keeps a due day as midnight UTC, so it is read as UTC. */
export function dayOf(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

/** The same day as the reader sees it: written in words, so it cannot turn around inside Arabic text. */
export function dayText(iso: string | null, locale: Locale): string {
  return iso ? formatDateOnly(new Date(iso), locale, 'UTC') : '';
}

/**
 * The project's own fields: where it stands, when it is due and what the handover needs.
 *
 * Only what the reader changed is sent. The API writes the fields it is given and leaves the rest, so
 * two people editing different fields of one project do not overwrite each other.
 */
export function ProjectRecord({
  project,
  locale,
  onSave,
}: {
  project: DeliveryProject;
  locale: Locale;
  onSave: (patch: ProjectPatch) => Promise<boolean>;
}) {
  const copy = COPY[locale];
  const stored = {
    status: project.status,
    health: project.health,
    dueAt: dayOf(project.dueAt),
    slaTargetDays: project.slaTargetDays === null ? '' : String(project.slaTargetDays),
    handoverNotes: project.handoverNotes,
  };
  const [draft, setDraft] = useState<Partial<typeof stored>>({});
  const [saving, setSaving] = useState(false);
  const form = { ...stored, ...draft };
  const changed = (Object.keys(stored) as Array<keyof typeof stored>).filter((key) => form[key] !== stored[key]);
  const slaInvalid = form.slaTargetDays !== '' && !/^[1-9]\d{0,4}$/.test(form.slaTargetDays);
  const edit = (patch: Partial<typeof stored>) => setDraft((current) => ({ ...current, ...patch }));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await onSave(Object.fromEntries(changed.map((key) => [key, form[key]])));
      if (saved) setDraft({});
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title={copy.title}>
      <FormGrid>
        <FormField label={copy.status}>
          <Select value={form.status} onValueChange={(status) => edit({ status })}>
            {projectStatusOptions(locale).map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </Select>
        </FormField>
        <FormField label={copy.health}>
          <Select value={form.health} onValueChange={(health) => edit({ health })}>
            {projectHealthOptions(locale).map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </Select>
        </FormField>
        <FormField label={copy.due}>
          <DatePicker value={form.dueAt} onChange={(dueAt) => edit({ dueAt })} />
        </FormField>
        <FormField label={copy.sla} error={slaInvalid ? copy.slaInvalid : null}>
          <Input
            inputMode="numeric"
            aria-invalid={slaInvalid ? true : undefined}
            value={form.slaTargetDays}
            onChange={(event) => edit({ slaTargetDays: event.target.value.trim() })}
          />
        </FormField>
      </FormGrid>
      <FormField label={copy.handover}>
        <Textarea
          rows={3}
          dir="auto"
          maxLength={4000}
          value={form.handoverNotes}
          onChange={(event) => edit({ handoverNotes: event.target.value })}
        />
      </FormField>
      <div className="crm-row" data-justify="end">
        <Button size="sm" loading={saving} disabled={!changed.length || slaInvalid} onClick={() => void save()}>
          {copy.save}
        </Button>
      </div>
    </SectionCard>
  );
}

const COPY = {
  en: {
    title: 'Project status',
    status: 'Status',
    health: 'Health',
    due: 'Due date',
    sla: 'SLA target (days)',
    slaInvalid: 'Enter a whole number of days.',
    handover: 'Handover notes',
    save: 'Save project',
  },
  ar: {
    title: 'حالة المشروع',
    status: 'الحالة',
    health: 'صحة المشروع',
    due: 'تاريخ التسليم',
    sla: 'هدف الـSLA (أيام)',
    slaInvalid: 'اكتب عدد أيام صحيح.',
    handover: 'ملاحظات التسليم',
    save: 'احفظ المشروع',
  },
} as const;
