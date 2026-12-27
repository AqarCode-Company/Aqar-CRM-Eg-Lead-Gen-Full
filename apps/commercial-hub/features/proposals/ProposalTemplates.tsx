'use client';
import { useEffect, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { SectionCard } from '@aqar/ui/workspace';
import { Button, FormField, Input, StatusText } from '@aqar/ui/primitives';
import type { ProposalChoices, ProposalClient, ProposalTemplate } from './proposalService';

/**
 * Offers the workspace makes often. A template holds the choices and no price, so using one fills
 * the form below and the figures come from the price list published now.
 */
export function ProposalTemplates({
  client,
  current,
  onUse,
}: {
  client: ProposalClient;
  /** What the form holds, which is what "save" keeps. */
  current: ProposalChoices;
  onUse: (template: ProposalTemplate) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [templates, setTemplates] = useState<ProposalTemplate[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    client
      .templates()
      .then((rows) => {
        if (live) setTemplates(rows);
      })
      .catch(() => {
        if (live) setError(ar ? 'مش قادر أقرأ القوالب.' : 'Templates could not be read.');
      });
    return () => {
      live = false;
    };
  }, [client, ar]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setTemplates(await client.templates());
    } catch {
      setError(ar ? 'الإجراء اترفض.' : 'The action was refused.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title={ar ? 'قوالب العروض' : 'Proposal templates'}>
      {templates?.length === 0 && (
        <p className="text-sm text-[var(--muted-foreground)]">
          {ar
            ? 'مفيش قوالب لسه. اختار الباقة والإضافات في العرض الجديد، وسمّيهم هنا.'
            : 'No templates yet. Choose the tier and add-ons in the new proposal, then name them here.'}
        </p>
      )}
      {templates?.map((template) => (
        <div key={template.id} className="crm-row" data-justify="between">
          <span className="text-sm font-medium">{template.name}</span>
          <div className="crm-row">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onUse(template)}
              aria-label={ar ? `استخدمه: ${template.name}` : `Use: ${template.name}`}
            >
              {ar ? 'استخدمه' : 'Use'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void run(() => client.deleteTemplate(template.id))}
              aria-label={ar ? `حذف: ${template.name}` : `Delete: ${template.name}`}
            >
              {ar ? 'حذف' : 'Delete'}
            </Button>
          </div>
        </div>
      ))}
      <FormField
        label={ar ? 'اسم القالب' : 'Template name'}
        hint={ar ? 'نفس الاسم بيحدّث القالب.' : 'The same name updates the template.'}
      >
        <Input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
      </FormField>
      <div>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !name.trim()}
          onClick={() =>
            void run(async () => {
              await client.saveTemplate({ name: name.trim(), ...current });
              setName('');
            })
          }
        >
          {ar ? 'احفظ اختيارات العرض الجديد كقالب' : 'Save the new proposal’s choices as a template'}
        </Button>
      </div>
      {error && (
        <StatusText wrap tone="error">
          {error}
        </StatusText>
      )}
    </SectionCard>
  );
}
