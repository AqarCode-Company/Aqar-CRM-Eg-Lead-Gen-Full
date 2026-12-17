import { useState } from 'react';
import { Globe2, Link2, ScanSearch, ShieldCheck } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { Form } from '../../components/ui/Form';
import { WebsiteLink } from '../../components/ui/WebsiteLink';
import { formatAppError } from '../../lib/errors';
import { fetchOnePage, type FetchOutcome } from '../../services/webToolService';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Input,
  LoadingState,
  StatusText,
} from '../../components/ui/Primitives';

/** The reason a fetch was refused, said in Arabic. The code is what the API returns. */
const REASON_KEY: Record<string, string> = {
  invalid_url: 'toolbox.reason.invalidUrl',
  not_public: 'toolbox.reason.notPublic',
  robots: 'toolbox.reason.robots',
  blocked: 'toolbox.reason.blocked',
  http: 'toolbox.reason.http',
  not_text: 'toolbox.reason.notText',
  network: 'toolbox.reason.network',
};

export function ToolboxView() {
  const { t } = useI18n();
  const [url, setUrl] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<FetchOutcome | null>(null);

  const run = async (event: React.FormEvent) => {
    event.preventDefault();
    setRunning(true);
    setError(null);
    try {
      setOutcome(await fetchOnePage(url));
    } catch (err) {
      setError(formatAppError(err, 'ar'));
    } finally {
      setRunning(false);
    }
  };

  const text = outcome?.ok ? outcome.text : '';

  return (
    <div className="crm-page-stack">
      <div className="crm-page-header">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('toolbox.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">{t('toolbox.subtitle')}</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScanSearch className="h-4 w-4 text-[var(--accent)]" />
            {t('toolbox.fetchTitle')}
          </CardTitle>
          <CardDescription>{t('toolbox.fetchDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="crm-panel">
          <Form className="crm-form-rows" onSubmit={(event) => void run(event)}>
            <FormField label={t('toolbox.fieldUrl')}>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  dir="ltr"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://"
                  required
                />
                <Button type="submit" loading={running}>
                  <Link2 className="me-1.5 h-4 w-4" />
                  {t('toolbox.fetch')}
                </Button>
              </div>
            </FormField>
          </Form>

          <ul className="crm-fact-list rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-[11px] text-[var(--muted-foreground)]">
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
              {t('toolbox.ruleRobots')}
            </li>
            <li className="flex items-center gap-2">
              <Globe2 className="h-3.5 w-3.5 text-[var(--accent)]" />
              {t('toolbox.ruleOnePage')}
            </li>
          </ul>
        </CardContent>
      </Card>

      {running && <LoadingState rows={4} />}

      {!running && error && (
        <Card>
          <CardContent>
            <StatusText tone="error" wrap>
              {error}
            </StatusText>
          </CardContent>
        </Card>
      )}

      {!running && !error && !outcome && (
        <EmptyState
          icon={ScanSearch}
          title={t('toolbox.empty')}
          description={t('toolbox.emptyDesc')}
        />
      )}

      {!running && outcome && !outcome.ok && (
        <Card>
          <CardHeader>
            <CardTitle>{t('toolbox.refused')}</CardTitle>
            <CardDescription>
              <WebsiteLink url={outcome.url} label={t('toolbox.refusedPage')} />
            </CardDescription>
          </CardHeader>
          <CardContent className="crm-panel">
            <StatusText tone="warning" wrap>
              {t(REASON_KEY[outcome.reason] ?? 'toolbox.reason.http')}
            </StatusText>
            <p className="text-xs text-[var(--muted-foreground)]">{outcome.detail}</p>
          </CardContent>
        </Card>
      )}

      {!running && outcome?.ok && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t('toolbox.resultTitle')}</CardTitle>
              <CardDescription>
                <WebsiteLink url={outcome.url} label={t('toolbox.fetchedPage')} />
              </CardDescription>
            </CardHeader>
            <CardContent className="crm-panel">
              <div className="crm-grid-3">
                <div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">{t('toolbox.status')}</div>
                  <StatusText tone="success">HTTP {outcome.statusCode}</StatusText>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">{t('toolbox.characters')}</div>
                  <div className="text-sm font-semibold tabular-nums text-[var(--foreground)]">
                    {outcome.characters}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">{t('toolbox.fieldsFound')}</div>
                  <div className="text-sm font-semibold tabular-nums text-[var(--foreground)]">
                    {outcome.fields.length}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {outcome.fields.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t('toolbox.fieldsTitle')}</CardTitle>
                <CardDescription>{t('toolbox.fieldsDesc')}</CardDescription>
              </CardHeader>
              <CardContent className="crm-panel">
                <ul className="crm-fact-list">
                  {outcome.fields.map((field) => (
                    <li key={field.key} className="border-b border-[var(--border)] pb-2 last:border-0 last:pb-0">
                      <div className="text-[11px] text-[var(--muted-foreground)]">{field.label}</div>
                      <div dir="ltr" className="break-all text-xs font-medium text-[var(--foreground)]">
                        {field.value}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t('toolbox.textTitle')}</CardTitle>
              <CardDescription>{t('toolbox.textDesc')}</CardDescription>
            </CardHeader>
            <CardContent>
              <pre
                dir="auto"
                className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-[11px] leading-6 text-[var(--muted-foreground)]"
              >
                {text.slice(0, 6000)}
              </pre>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
