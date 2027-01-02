import { useCallback, useEffect, useState } from 'react';
import { formatAppError } from '@aqar/shared-utils';
import { ShieldCheck, Terminal } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Badge } from '@aqar/ui/controls';
import {
  Button,
  Card,
  FormField,
  Input,
  LabelledCheckbox,
  LoadingState,
  Select,
  Switch,
} from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../workspace/useWorkspaceTimezone';
import { AssistantDesk } from './AssistantDesk';
import { ProviderCard } from './ProviderCard';
import { SkillsPanel } from './SkillsPanel';

/**
 * The model verified on Egyptian-Arabic customer replies. Marked, not enforced: the owner still
 * picks, but the screen says which one was actually tested on that work.
 */
const RECOMMENDED_MODEL_ID = 'gemini-3.5-flash-lite';
import { Inset } from '@aqar/ui/layout';
import { PageHeader } from '@aqar/ui/page-header';
import { API_TOKEN_SCOPES, type ApiTokenScope } from '../crm/apiTokenScopes';
import {
  fetchAssistantModels,
  fetchAssistantSettings,
  listApiTokens,
  mintApiToken,
  revokeApiToken,
  updateAssistantSettings,
  type ApiToken,
  type AssistantCatalogue,
  type AssistantSettings,
} from '../crm/assistantService';

/**
 * The assistant's own screen: which providers exist, what the assistant is allowed to do, and the
 * API tokens the Instinct integration uses.
 *
 * No key is readable here. A provider shows a masked hint, because the server does not return the
 * key to anything.
 */
export function AssistantView() {
  const { t, locale } = useI18n();
  const timezone = useWorkspaceTimezone();
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [catalogue, setCatalogue] = useState<AssistantCatalogue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [tokenLabel, setTokenLabel] = useState('');
  const [tokenScopes, setTokenScopes] = useState<ApiTokenScope[]>(['companies:read']);
  const [minted, setMinted] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      setError(formatAppError(err, locale, t('assistant.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [locale, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async (patch: { enabled?: boolean; providerId?: string | null; modelId?: string | null }) => {
    setBusy(true);
    setError(null);
    try {
      setSettings(await updateAssistantSettings(patch));
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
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
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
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
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  // A reload after a provider is saved keeps the screen, and the conversation on it.
  if (loading && !settings) return <LoadingState />;

  const models = catalogue?.groups.flatMap((group) =>
    group.models.map((model) => ({ ...model, providerLabel: group.providerLabel })),
  ) ?? [];

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('assistant.title')} />

      {error && (
        <p role="alert" className="text-xs text-[var(--error-text)]">
          {error}
        </p>
      )}

      <AssistantDesk settings={settings} catalogue={catalogue} timezone={timezone} />

      <ProviderCard providers={settings?.providers ?? []} onChanged={() => void load()} />

      <Card className="crm-panel">
        <div className="crm-row" data-wrap="false">
          <ShieldCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold">{t('assistant.permissionsTitle')}</h2>
        </div>
        <p className="mt-[var(--space-1)] text-xs text-[var(--muted-foreground)]">{t('assistant.permissionsBody')}</p>
        <div className="mt-[var(--space-2)] flex flex-wrap gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))]">
          {(settings?.permissions.tools ?? []).map((tool) => (
            <Badge key={tool}>{tool}</Badge>
          ))}
        </div>
        <div className="mt-[var(--space-4)] flex flex-wrap items-center gap-[var(--space-4)]">
          <div className="crm-row" data-wrap="false">
            <Switch
              checked={settings?.enabled ?? false}
              onCheckedChange={(next) => {
                void saveSettings({ enabled: next });
              }}
              aria-label={t('assistant.toggle')}
            />
            <span className="text-xs">{settings?.enabled ? t('assistant.toggleLabel') : t('assistant.off')}</span>
          </div>
          <label className="crm-row text-xs" data-wrap="false">
            <span>{t('assistant.defaultModel')}</span>
            <Select
              value={
                settings?.providerId && settings?.modelId
                  ? `${settings.providerId}::${settings.modelId}`
                  : ''
              }
              onChange={(event) => {
                const [providerId, modelId] = String(event.target.value).split('::');
                void saveSettings({ providerId, modelId });
              }}
              className="min-w-[var(--control-min-width)]"
              aria-label={t('assistant.defaultModel')}
            >
              <option value="">{t('assistant.modelUnset')}</option>
              {catalogue?.groups.map((group) => (
                <optgroup key={group.providerId} label={group.providerLabel}>
                  {group.models.map((model) => (
                    <option key={`${group.providerId}::${model.id}`} value={`${group.providerId}::${model.id}`}>
                      {`${model.name} — ${
                        model.free
                          ? t('assistant.free')
                          : model.priceKnown && model.promptPricePerMTok !== null
                            ? `${model.promptPricePerMTok.toFixed(2)}/M`
                            : t('assistant.priceUnknown')
                      }${model.probe?.status === 'ok' ? '' : ` · ${t('assistant.unverified')}`}${
                        model.id === RECOMMENDED_MODEL_ID ? ` · ${t('assistant.recommended')}` : ''
                      }`}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </label>
        </div>
        <p className="mt-[var(--space-3)] text-2xs text-[var(--muted-foreground)]">
          {`${t('assistant.freeTierNote')} ${settings?.freeTier.perDayNew ?? 50} ${t('assistant.requestsPerDay')} · ${settings?.freeTier.perMinute ?? 20} ${t('assistant.requestsPerMinute')}`}
          {settings?.account?.freeModelDaily.limit
            ? ` · ${t('assistant.quotaUsed')} ${settings.account.freeModelDaily.used ?? 0} / ${settings.account.freeModelDaily.limit}`
            : ''}
        </p>
        {!settings?.encryptionConfigured && (
          <p className="mt-[var(--space-1)] text-xs text-[var(--warning-text)]">{t('assistant.noEncryption')}</p>
        )}
        {models.length > 0 && (
          <p className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
            {`${t('assistant.catalogueLine')} ${catalogue?.counts.total ?? 0} · ${catalogue?.counts.free ?? 0} ${t('assistant.free')} · ${catalogue?.counts.paid ?? 0} ${t('assistant.paid')} · ${catalogue?.counts.unpriced ?? 0} ${t('assistant.priceUnknown')}`}
          </p>
        )}
      </Card>

      <SkillsPanel catalogue={catalogue} />

      <Card className="crm-panel">
        <div className="crm-row" data-wrap="false">
          <Terminal className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold">{t('assistant.tokensTitle')}</h2>
        </div>
        <p className="mt-[var(--space-1)] text-xs text-[var(--muted-foreground)]">{t('assistant.tokensBody')}</p>
        <div className="mt-[var(--space-3)] flex flex-wrap items-end gap-[var(--space-2)]">
          <FormField label={t('assistant.tokenLabel')} className="min-w-[var(--control-min-width)] flex-1">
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
        <div className="mt-[var(--space-2)] flex flex-wrap gap-x-[var(--space-4)] gap-y-[var(--space-1)]">
          {API_TOKEN_SCOPES.map((scope) => (
            <LabelledCheckbox
              key={scope}
              checked={tokenScopes.includes(scope)}
              onCheckedChange={(checked) =>
                setTokenScopes((current) =>
                  checked ? [...current, scope] : current.filter((value) => value !== scope),
                )
              }
              label={t(`assistant.scopes.${scope}`)}
            />
          ))}
        </div>
        {minted && (
          <Inset tone="accent" className="mt-[var(--space-3)]">
            <p className="text-xs">{t('assistant.tokenOnce')}</p>
            <code className="mt-[var(--space-1)] block break-all text-xs" dir="ltr">
              {minted}
            </code>
          </Inset>
        )}
        <div className="crm-stack mt-[var(--space-3)]">
          {tokens.length === 0 && (
            <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.noTokens')}</p>
          )}
          {tokens.map((token) => (
            <div
              key={token.id}
              className="flex flex-wrap items-center justify-between gap-[var(--space-2)] rounded-[var(--radius)] border border-[var(--border)] px-[var(--space-2)] py-[calc(var(--space-1)+var(--space-px)+var(--space-px))]"
            >
              <div>
                <p className="text-xs font-semibold">{token.label}</p>
                <p className="w-fit text-2xs text-[var(--muted-foreground)]" dir="ltr">
                  {`${token.prefix}… · ${token.scopes.join(', ')}`}
                </p>
                <p className="text-2xs text-[var(--muted-foreground)]">
                  {locale === 'ar' ? 'ينتهي في ' : 'Expires '}
                  {new Intl.DateTimeFormat(locale).format(new Date(token.expiresAt))}
                </p>
              </div>
              <div className="crm-row" data-wrap="false">
                <span className="text-2xs text-[var(--muted-foreground)]">
                  {token.revokedAt
                    ? t('assistant.revoked')
                    : Date.parse(token.expiresAt) <= Date.now()
                      ? (locale === 'ar' ? 'منتهي' : 'Expired')
                      : t('assistant.active')}
                </span>
                {!token.revokedAt && Date.parse(token.expiresAt) > Date.now() && (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`${t('assistant.tokenRevoke')} · ${token.label}`}
                    onClick={() => void revoke(token.id)}
                  >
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
