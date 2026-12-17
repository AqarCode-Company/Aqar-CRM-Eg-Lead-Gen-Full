import { useCallback, useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Terminal } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { Badge } from '../../components/ui/Controls';
import {
  Button,
  Card,
  FormField,
  Input,
  LabelledCheckbox,
  LoadingState,
  Select,
  StatusText,
  Switch,
} from '../../components/ui/Primitives';
import {
  API_TOKEN_SCOPES,
  clearAssistantKey,
  fetchAssistantModels,
  fetchAssistantSettings,
  listApiTokens,
  mintApiToken,
  revokeApiToken,
  saveAssistantKey,
  updateAssistantSettings,
  type ApiToken,
  type AssistantCatalogue,
  type AssistantSettings,
} from '../../services/assistantService';

/**
 * The assistant's own screen: the provider key, what the assistant is allowed to do, and the API
 * tokens the Instinct integration uses.
 *
 * The key is written once and read back as a masked hint only. Nothing on this screen can reveal it
 * again, because the server does not return it.
 */
export function AssistantView() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [catalogue, setCatalogue] = useState<AssistantCatalogue | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyDraft, setKeyDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [tokenLabel, setTokenLabel] = useState('');
  const [tokenScopes, setTokenScopes] = useState<string[]>(['companies:read']);
  const [minted, setMinted] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextSettings, nextCatalogue, tokenList] = await Promise.all([
        fetchAssistantSettings(),
        fetchAssistantModels().catch(() => null),
        listApiTokens().catch(() => ({ tokens: [] as ApiToken[] })),
      ]);
      setSettings(nextSettings);
      if (nextCatalogue) setCatalogue(nextCatalogue);
      setTokens(tokenList.tokens);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assistant.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveKey = async () => {
    if (!keyDraft.trim()) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await saveAssistantKey(keyDraft.trim());
      setKeyDraft('');
      setMessage(`${t('assistant.keySaved')} ${result.keyHint}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assistant.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const removeKey = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await clearAssistantKey();
      setMessage(t('assistant.keyCleared'));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assistant.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const mint = async () => {
    setBusy(true);
    setError(null);
    setMinted(null);
    try {
      const result = await mintApiToken(tokenLabel.trim(), tokenScopes);
      setMinted(result.token);
      setTokenLabel('');
      const list = await listApiTokens();
      setTokens(list.tokens);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assistant.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setBusy(true);
    try {
      await revokeApiToken(id);
      const list = await listApiTokens();
      setTokens(list.tokens);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assistant.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      {error && <p className="text-xs text-[var(--error)]">{error}</p>}
      {message && <p className="text-xs text-[var(--accent)]">{message}</p>}

      <Card className="p-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold">{t('assistant.keyTitle')}</h2>
        </div>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t('assistant.keyBody')}</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <FormField label={t('assistant.keyLabel')} className="min-w-[280px] flex-1">
            <Input
              type="password"
              value={keyDraft}
              onChange={(event) => setKeyDraft(event.target.value)}
              placeholder="sk-or-v1-…"
              autoComplete="off"
              spellCheck={false}
            />
          </FormField>
          <Button onClick={() => void saveKey()} loading={busy} disabled={!keyDraft.trim()}>
            {t('assistant.keySave')}
          </Button>
          {settings?.hasKey && (
            <Button variant="outline" onClick={() => void removeKey()} disabled={busy}>
              {t('assistant.keyRemove')}
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs">
          {settings?.hasKey ? (
            <StatusText tone="success">
              {`${t('assistant.keyStored')} ${settings.keyHint ?? ''}`}
            </StatusText>
          ) : (
            <StatusText tone="warning">{t('assistant.keyMissing')}</StatusText>
          )}
        </p>
        {!settings?.encryptionConfigured && (
          <p className="mt-1 text-xs text-[var(--warning)]">{t('assistant.noEncryption')}</p>
        )}
      </Card>

      <Card className="p-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold">{t('assistant.permissionsTitle')}</h2>
        </div>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">
          {t('assistant.permissionsBody')}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(settings?.permissions.tools ?? []).map((tool) => (
            <Badge key={tool}>{tool}</Badge>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch
              checked={settings?.enabled ?? false}
              onCheckedChange={(next) => {
                void updateAssistantSettings({ enabled: next }).then(setSettings);
              }}
              aria-label={t('assistant.toggle')}
            />
            <span className="text-xs">{t('assistant.toggleLabel')}</span>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span>{t('assistant.defaultModel')}</span>
            <Select
              value={settings?.modelId ?? ''}
              onChange={(event) => {
                void updateAssistantSettings({ modelId: event.target.value }).then(setSettings);
              }}
              className="min-w-[220px]"
            >
              <option value="">{t('assistant.modelUnset')}</option>
              {catalogue?.grouped.free.map((model) => (
                <option key={model.id} value={model.id}>
                  {`${model.name} — ${t('assistant.free')}`}
                </option>
              ))}
              {catalogue?.grouped.paid.map((model) => (
                <option key={model.id} value={model.id}>
                  {`${model.name} — $${model.promptPricePerMTok.toFixed(2)}/M`}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <p className="mt-3 text-[11px] text-[var(--muted-foreground)]">
          {`${t('assistant.freeTierNote')} ${settings?.freeTier.perDayNew ?? 50} ${t('assistant.requestsPerDay')} · ${settings?.freeTier.perMinute ?? 20} ${t('assistant.requestsPerMinute')} · ${settings?.freeTier.perDayWithCredits ?? 1000} ${t('assistant.withCredits')}`}
        </p>
      </Card>

      <Card className="p-4">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold">{t('assistant.tokensTitle')}</h2>
        </div>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t('assistant.tokensBody')}</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <FormField label={t('assistant.tokenLabel')} className="min-w-[200px] flex-1">
            <Input
              value={tokenLabel}
              onChange={(event) => setTokenLabel(event.target.value)}
              placeholder={t('assistant.tokenLabelHint')}
            />
          </FormField>
          <Button
            onClick={() => void mint()}
            loading={busy}
            disabled={!tokenLabel.trim() || tokenScopes.length === 0}
          >
            {t('assistant.tokenMint')}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {API_TOKEN_SCOPES.map((scope) => (
            <LabelledCheckbox
              key={scope}
              checked={tokenScopes.includes(scope)}
              onCheckedChange={(checked) =>
                setTokenScopes((current) =>
                  checked ? [...current, scope] : current.filter((value) => value !== scope),
                )
              }
              label={scope}
            />
          ))}
        </div>
        {minted && (
          <div className="mt-3 rounded-lg border border-[var(--accent)] p-2">
            <p className="text-xs">{t('assistant.tokenOnce')}</p>
            <code className="mt-1 block break-all text-xs" dir="ltr">
              {minted}
            </code>
          </div>
        )}
        <div className="mt-3 space-y-2">
          {tokens.length === 0 && (
            <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.noTokens')}</p>
          )}
          {tokens.map((token) => (
            <div
              key={token.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-2 py-1.5"
            >
              <div>
                <p className="text-xs font-semibold">{token.label}</p>
                <p className="text-[11px] text-[var(--muted-foreground)]" dir="ltr">
                  {`${token.prefix}… · ${token.scopes.join(', ')}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--muted-foreground)]">
                  {token.revokedAt ? t('assistant.revoked') : t('assistant.active')}
                </span>
                {!token.revokedAt && (
                  <Button size="sm" variant="outline" onClick={() => void revoke(token.id)}>
                    {t('assistant.tokenRevoke')}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
