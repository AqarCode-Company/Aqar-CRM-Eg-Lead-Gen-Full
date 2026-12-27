import { useState } from 'react';
import { formatAppError } from '@aqar/shared-utils';
import { Plug, Trash2 } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Badge } from '@aqar/ui/controls';
import {
  Button,
  Card,
  FormField,
  Input,
  LabelledCheckbox,
  Select,
  StatusText,
  Switch,
} from '@aqar/ui/primitives';
import {
  deleteAssistantProvider,
  probeAssistantProvider,
  retestAssistantProvider,
  refreshAssistantProviderModels,
  saveAssistantProvider,
  setAssistantProviderOptions,
  testAssistantProvider,
  type AssistantProviderSummary,
  type ConnectionTest,
} from '../crm/assistantService';

type Kind = 'openrouter' | 'openai_compatible';

/**
 * A provider's failure, said in Arabic with what to do about it.
 *
 * A raw "HTTP 429" on his own key, in front of a client, is the kind of line that gets screenshotted and
 * shouted about: it says nothing about whose fault it is or what to do next. The status is read here and
 * turned into a sentence; the provider's own wording stays in the console.
 */
export function providerTestFailure(error: string | null | undefined, t: (key: string) => string): string {
  const text = String(error ?? '');
  const match = text.match(/\b(4\d\d|5\d\d)\b/);
  const status = Number(match ? match[1] : 0);
  if (status === 401 || status === 403) return t('assistant.testFailedAuth');
  if (status === 402) return t('assistant.testFailedCredit');
  if (status === 429) return t('assistant.testFailedRate');
  if (status >= 500) return t('assistant.testFailedProvider');
  if (/timeout|timed out|ETIMEDOUT/i.test(text)) return t('assistant.testFailedTimeout');
  if (/fetch|network|ENOTFOUND|ECONN/i.test(text)) return t('assistant.testFailedNetwork');
  return t('assistant.testFailedUnknown');
}

/**
 * Adding a provider is configuration, not code: a name, a base URL and a key. The provider is tested
 * before it is saved, so the list never holds something that was never proven to answer.
 */
export function ProviderCard({
  providers,
  onChanged,
}: {
  providers: AssistantProviderSummary[];
  onChanged: () => void;
}) {
  const { t, locale } = useI18n();
  const [kind, setKind] = useState<Kind>('openai_compatible');
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [key, setKey] = useState('');
  const [allowFallback, setAllowFallback] = useState(false);
  const [test, setTest] = useState<ConnectionTest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One place for the failures the provider row actions can produce; each of them used to be an
  // unhandled rejection that left the card looking as if nothing had been pressed.
  const fail = (err: unknown) => setError(formatAppError(err, locale, t('assistant.saveFailed')));

  const runProviderAction = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const input = { kind, label: label.trim(), baseUrl: baseUrl.trim(), key: key.trim() };

  const runTest = async () => {
    setBusy(true);
    setError(null);
    setTest(null);
    try {
      setTest(await testAssistantProvider(input));
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveAssistantProvider({ ...input, allowFallback });
      setLabel('');
      setBaseUrl('');
      setKey('');
      setTest(null);
      onChanged();
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="crm-panel">
      <div className="crm-row" data-wrap="false">
        <Plug className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        <h2 className="text-sm font-semibold">{t('assistant.providersTitle')}</h2>
      </div>
      <p className="mt-[var(--space-1)] text-xs text-[var(--muted-foreground)]">{t('assistant.providersBody')}</p>
      <p className="mt-[var(--space-2)] text-xs leading-relaxed text-[var(--foreground)]">{t('assistant.privacyNote')}</p>

      <div className="crm-stack mt-[var(--space-3)]">
        {providers.length === 0 && (
          <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.noProviders')}</p>
        )}
        {providers.map((provider) => (
          <div
            key={provider.id}
            className="rounded-[var(--radius)] border border-[var(--border)] px-[var(--space-3)] py-[var(--space-2)]"
          >
            <div className="crm-row" data-justify="between">
              <div>
                <p className="text-xs font-semibold">
                  {provider.label}{' '}
                  <Badge>{provider.kind === 'openrouter' ? 'OpenRouter' : 'OpenAI-compatible'}</Badge>
                </p>
                <p className="w-fit text-2xs text-[var(--muted-foreground)]" dir="ltr">
                  {`${provider.baseUrl} · ${provider.modelsCount} ${t('assistant.modelsWord')} · ${provider.keyHint ?? ''}`}
                </p>
                <p className="text-2xs text-[var(--muted-foreground)]">
                  {`${t('assistant.selectable')} ${provider.selectable ?? 0} / ${provider.modelsCount}`}
                </p>
                <p className={`text-2xs ${provider.lastTest ? (provider.lastTest.ok ? 'text-[var(--accent-text)]' : 'text-[var(--error-text)]') : 'text-[var(--muted-foreground)]'}`}>
                  {provider.lastTest
                    ? `${t('assistant.lastTest')} ${provider.lastTest.at.slice(0, 16).replace('T', ' ')} · ${provider.lastTest.ok ? t('assistant.testOk') : providerTestFailure(provider.lastTest.error, t)}`
                    : t('assistant.neverTested')}
                </p>
              </div>
              <div className="crm-row" data-wrap="false">
                <LabelledCheckbox
                  disabled={busy}
                  checked={provider.allowFallback}
                  onCheckedChange={(next) => {
                    void runProviderAction(() =>
                      setAssistantProviderOptions({ id: provider.id, allowFallback: next }),
                    );
                  }}
                  label={`${t('assistant.allowFallback')} · ${provider.label}`}
                />
                <Switch
                  disabled={busy}
                  checked={provider.enabled}
                  onCheckedChange={(next) => {
                    void runProviderAction(() => setAssistantProviderOptions({ id: provider.id, enabled: next }));
                  }}
                  aria-label={`${t('assistant.providerEnabled')} · ${provider.label}`}
                />
                <Button
                  size="sm"
                  disabled={busy}
                  variant="ghost"
                  aria-label={`${t('assistant.providerDelete')} · ${provider.label}`}
                  onClick={() => {
                    void runProviderAction(() => deleteAssistantProvider(provider.id));
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
            <div className="mt-[var(--space-1)] flex gap-[var(--space-3)]">
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  void runProviderAction(() => refreshAssistantProviderModels(provider.id));
                }}
              >
                {t('assistant.refreshModels')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  void runProviderAction(() => probeAssistantProvider(provider.id));
                }}
              >
                {t('assistant.probeModels')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  void runProviderAction(() => retestAssistantProvider(provider.id));
                }}
              >
                {t('assistant.retest')}
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-[var(--space-4)] crm-grid-2">
        <label className="text-xs">
          <span className="text-[var(--muted-foreground)]">{t('assistant.providerKind')}</span>
          <Select
            value={kind}
            onChange={(event) => setKind(event.target.value as Kind)}
            className="mt-[var(--space-1)] w-full"
            aria-label={t('assistant.providerKind')}
          >
            <option value="openai_compatible">{t('assistant.kindCompatible')}</option>
            <option value="openrouter">{t('assistant.kindOpenRouter')}</option>
          </Select>
        </label>
        <FormField label={t('assistant.providerName')}>
          <Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Groq" />
        </FormField>
        {kind === 'openai_compatible' && (
          <FormField label={t('assistant.providerBaseUrl')} className="sm:col-span-2">
            <Input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.groq.com/openai/v1"
              dir="ltr"
            />
          </FormField>
        )}
        <FormField label={t('assistant.providerKey')} className="sm:col-span-2">
          <Input
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="sk-…"
            autoComplete="off"
            spellCheck={false}
          />
        </FormField>
      </div>

      <div className="mt-[var(--space-2)] flex flex-wrap items-center gap-[var(--space-3)]">
        <Button variant="outline" onClick={() => void runTest()} loading={busy} disabled={!key.trim()}>
          {t('assistant.providerTest')}
        </Button>
        <Button onClick={() => void save()} loading={busy} disabled={!key.trim() || !label.trim()}>
          {t('assistant.providerSave')}
        </Button>
        <LabelledCheckbox
          checked={allowFallback}
          onCheckedChange={setAllowFallback}
          label={t('assistant.allowFallback')}
        />
      </div>

      {test && (
        <div className="mt-[var(--space-2)] text-xs break-words">
          {test.ok ? (
            <StatusText tone="success">
              {`${t('assistant.testOk')} ${test.models} ${t('assistant.modelsWord')} · ${test.modelId ?? ''} · ${test.latencyMs}ms${test.reply ? ` · ${test.reply}` : ''}`}
            </StatusText>
          ) : (
            <StatusText tone="error">{providerTestFailure(test.error, t)}</StatusText>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-[var(--space-2)] text-xs text-[var(--error-text)]">{error}</p>}
    </Card>
  );
}
