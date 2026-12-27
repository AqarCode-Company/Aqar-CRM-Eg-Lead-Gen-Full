import { useState } from 'react';
import { Badge } from '@aqar/ui/controls';
import { Button, StatusText } from '@aqar/ui/primitives';
import { Grid, Inset } from '@aqar/ui/layout';
import { SectionCard } from '@aqar/ui/workspace';
import { useI18n } from '@aqar/i18n';
import { promptExamples } from './prompt-examples';

/**
 * The six worked examples the generator ships with.
 *
 * Each card says which builder and tier produced the file, what the file contains, and the exact command
 * that regenerates it, so an example can be reproduced rather than taken on trust.
 */
export function PromptExamples() {
  const { t } = useI18n();
  const rows = promptExamples();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copy = async (id: string, command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedId(id);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <SectionCard title={t('websites.prompt.examplesTitle')} description={t('websites.prompt.examplesHint')}>
      <Grid columns={2}>
        {rows.map((row) => (
          <Inset key={row.id}>
            <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
              <span className="text-sm font-medium text-[var(--foreground)]">{row.builderName}</span>
              <span className="font-mono-tech text-xs tabular-nums text-[var(--muted-foreground)]">
                {new Intl.NumberFormat('en-GB').format(row.chars)} {t('websites.prompt.chars')}
              </span>
            </div>
            <div className="flex flex-wrap gap-[var(--space-1)]">
              {row.tierName && <Badge>{row.tierName}</Badge>}
              {row.stackName && <Badge>{row.stackName}</Badge>}
              {row.includesGate && <Badge tone="success">{t('websites.prompt.gate')}</Badge>}
            </div>
            {row.addonNames.length > 0 && (
              <div className="flex flex-wrap items-center gap-[var(--space-1)]">
                <span className="text-xs text-[var(--muted-foreground)]">{t('websites.prompt.addonsLabel')}</span>
                {row.addonNames.map((addon) => (
                  <Badge key={addon}>{addon}</Badge>
                ))}
              </div>
            )}
            <code
              dir="ltr"
              className="block break-all rounded-[var(--radius)] bg-[var(--canvas)] p-[var(--space-2)] text-start text-xs text-[var(--muted-foreground)]"
            >
              {row.command}
            </code>
            <div className="flex items-center gap-[var(--space-2)]">
              <Button size="sm" variant="outline" onClick={() => void copy(row.id, row.command)}>
                {t('websites.prompt.copyCommand')}
              </Button>
              {copiedId === row.id && <StatusText tone="success">{t('websites.prompt.copied')}</StatusText>}
            </div>
          </Inset>
        ))}
      </Grid>
    </SectionCard>
  );
}
