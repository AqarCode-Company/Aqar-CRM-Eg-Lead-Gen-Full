import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime } from '../../lib/formatting';
import {
  fetchTemplates,
  syncTemplates,
  type MessageTemplate,
  type TemplateAccount,
} from '../../services/templateService';
import { socialErrorText } from './socialErrors';
import { SocialNotice } from './SocialNotice';

/**
 * The templates screen: what Meta has approved, what it refused, and what is still waiting.
 *
 * A template is created at Meta, not here. Outside the 24-hour service window an approved template is
 * the only thing that may be sent, so this screen answers one question: which of them can be sent
 * today. A template that is not approved is drawn as not approved and never as ready.
 */

/**
 * Meta refuses with a code, and the owner should read a sentence. The codes we have seen are
 * translated; anything else says plainly that Meta refused and leaves the code in the log, not in
 * the sentence.
 */
const REASON_KEYS = [
  'CONTENT_TOO_PROMOTIONAL',
  'PROMOTIONAL_CONTENT',
  'INCORRECT_CATEGORY',
  'INVALID_FORMAT',
  'INVALID_PARAMETER',
  'PARAMETER_MISMATCH',
  'MISSING_VARIABLE',
  'ABUSIVE_CONTENT',
] as const;


const STATUS_TONE: Record<MessageTemplate['status'], string> = {
  approved: 'var(--success)',
  pending: 'var(--warning)',
  rejected: 'var(--error)',
  paused: 'var(--muted-foreground)',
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
    <div className="section-stack">
      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {notice && <SocialNotice tone="success">{notice}</SocialNotice>}

      <Card className="card-anatomy">
        <CardHeader>
          <CardTitle>{t('social.templates.title')}</CardTitle>
        </CardHeader>
        <CardContent className="card-rows">
          <p className="text-xs leading-6 text-[var(--muted-foreground)]">{t('social.templates.intro')}</p>
          <div className="flex flex-wrap items-end gap-[var(--space-3)]">
            <Button variant="secondary" loading={busy} onClick={() => void sync()} disabled={!waba}>
              <RefreshCw className="w-4 h-4" />
              {t('social.templates.sync')}
            </Button>
            <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
              <span>
                {t('social.templates.status.approved')}: {counts.approved}
              </span>
              <span>
                {t('social.templates.status.pending')}: {counts.pending}
              </span>
              <span>
                {t('social.templates.status.rejected')}: {counts.rejected}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {templates.length === 0 ? (
        <Card className="card-anatomy">
          <CardContent className="p-[var(--space-4)] text-sm leading-7 text-[var(--muted-foreground)]">
            {accounts.length === 0
              ? t('social.templates.emptyNoAccount')
              : !waba
                ? t('social.templates.emptyNoWaba')
                : t('social.templates.empty')}
          </CardContent>
        </Card>
      ) : (
        templates.map((template) => (
          <Card key={template.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>{template.name}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <div className="flex flex-wrap items-center gap-[var(--space-3)] text-xs">
                <span
                  className="rounded-full border px-[var(--space-2)] py-[var(--space-1)] font-medium"
                  style={{
                    color: STATUS_TONE[template.status],
                    borderColor: STATUS_TONE[template.status],
                  }}
                >
                  {t(`social.templates.status.${template.status}`)}
                </span>
                <span className="text-[var(--muted-foreground)]">{t(`social.templates.category.${template.category}`)}</span>
                <span className="text-[var(--muted-foreground)]">{template.language}</span>
                <span className="text-[var(--muted-foreground)]">
                  {formatDateTime(new Date(template.updatedAt), locale)}
                </span>
                {template.accountName && (
                  <span className="text-[var(--muted-foreground)]">{template.accountName}</span>
                )}
              </div>
              <p className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-3)] text-sm leading-6 whitespace-pre-wrap">
                {template.body ?? '—'}
              </p>
              {template.variables.length > 0 && (
                <div className="text-xs text-[var(--muted-foreground)]">
                  {t('social.templates.variables')}: {template.variables.join(', ')}
                </div>
              )}
              {template.rejectedReason && (
                <SocialNotice tone="error">
                  {t('social.templates.reasonLabel')}: {reasonText(template.rejectedReason)}
                </SocialNotice>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
