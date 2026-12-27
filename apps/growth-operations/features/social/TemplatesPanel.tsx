import { Alert } from '@aqar/ui/layout';
import { MessageSquareText } from 'lucide-react';
import { EmptyState } from '@aqar/ui/primitives';
import { FactsGrid, SectionCard } from '@aqar/ui/workspace';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@aqar/ui/primitives';
import { Badge } from '@aqar/ui/controls';
import { useI18n } from '@aqar/i18n';
import { formatDateTime } from '@aqar/ui/formatting';
import { fetchTemplates, syncTemplates, type MessageTemplate, type TemplateAccount } from './templateService';
import { socialErrorText } from './socialErrors';

/**
 * The templates screen: what Meta has approved, what it refused, and what is still waiting.
 *
 * A template is created at Meta, not here. Outside the 24-hour service window an approved template is
 * the only thing that may be sent, so this screen answers one question: which of them can be sent
 * today. A template that is not approved is drawn as not approved and never as ready.
 */

const STATUS_TONE: Record<MessageTemplate['status'], 'success' | 'warning' | 'danger' | 'neutral'> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
  paused: 'neutral',
};

export function TemplatesPanel() {
  const { t, locale } = useI18n();
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [accounts, setAccounts] = useState<TemplateAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetchTemplates();
      setTemplates(response.templates);
      setAccounts(response.accounts);
    } catch (err) {
      setError(socialErrorText(t, err));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const sync = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await syncTemplates();
      setNotice(`${t('social.templates.synced')}: ${result.stored}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const reasonText = (code: string): string => {
    const key = `social.templates.reason.${code}`;
    const text = t(key);
    return text && text !== key ? text : t('social.templates.reason.generic');
  };

  const counts = {
    approved: templates.filter((entry) => entry.status === 'approved').length,
    pending: templates.filter((entry) => entry.status === 'pending').length,
    rejected: templates.filter((entry) => entry.status === 'rejected').length,
  };
  const waba = accounts.find((entry) => entry.waba) ?? null;

  return (
    <div className="crm-page-stack">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <SectionCard
        title={t('social.templates.title')}
        description={t('social.templates.intro')}
        actions={
          <Button size="sm" variant="secondary" loading={busy} onClick={() => void sync()} disabled={!waba}>
            <RefreshCw aria-hidden="true" />
            <span>{t('social.templates.sync')}</span>
          </Button>
        }
      >
        <FactsGrid
          items={(['approved', 'pending', 'rejected'] as const).map((status) => ({
            label: t(`social.templates.status.${status}`),
            value: counts[status],
          }))}
        />
      </SectionCard>

      {templates.length === 0 ? (
        <EmptyState
          icon={MessageSquareText}
          headingLevel={2}
          title={
            accounts.length === 0
              ? t('social.templates.emptyNoAccount')
              : !waba
                ? t('social.templates.emptyNoWaba')
                : t('social.templates.empty')
          }
        />
      ) : (
        templates.map((template) => (
          <SectionCard key={template.id} title={template.name}>
            <div className="flex flex-wrap items-center gap-[var(--space-3)] text-xs">
              <Badge tone={STATUS_TONE[template.status]}>{t(`social.templates.status.${template.status}`)}</Badge>
              <span className="text-[var(--muted-foreground)]">
                {t(`social.templates.category.${template.category}`)}
              </span>
              <span className="text-[var(--muted-foreground)]">{template.language}</span>
              <span className="text-[var(--muted-foreground)]">
                {formatDateTime(new Date(template.updatedAt), locale)}
              </span>
              {template.accountName && <span className="text-[var(--muted-foreground)]">{template.accountName}</span>}
            </div>
            <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-3)] text-sm leading-relaxed whitespace-pre-wrap">
              {template.body ?? '—'}
            </p>
            {template.variables.length > 0 && (
              <div className="text-xs text-[var(--muted-foreground)]">
                {t('social.templates.variables')}: {template.variables.join(', ')}
              </div>
            )}
            {template.rejectedReason && (
              <Alert tone="error">
                {t('social.templates.reasonLabel')}: {reasonText(template.rejectedReason)}
              </Alert>
            )}
          </SectionCard>
        ))
      )}
    </div>
  );
}
