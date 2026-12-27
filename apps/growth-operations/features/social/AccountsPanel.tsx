import { Alert } from '@aqar/ui/layout';
import { Plus, Share2 } from 'lucide-react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { EmptyState } from '@aqar/ui/primitives';
import { DataCard, FormDialog, RecordItem, RecordList } from '@aqar/ui/workspace';
import { useCallback, useEffect, useState } from 'react';
import { Link2, Unplug } from 'lucide-react';
import { Button, FormField, Input, Select, StatusText, Textarea } from '@aqar/ui/primitives';
import { useI18n } from '@aqar/i18n';
import { socialCopy } from './socialCopy';
import { fetchCampaignSignals, type CompanySignalsRow } from '../campaigns/campaignService';
import {
  connectAccount,
  disconnectAccount,
  fetchAccounts,
  oauthStart,
  saveAccount,
  type SocialAccount,
  type SocialPlatform,
} from './socialService';
import { socialErrorText } from './socialErrors';

/**
 * The accounts. A page is connected with a token, or through the OAuth route when the app is
 * configured; either way the token is checked against the page before it is stored, and the screen
 * only ever learns that a token exists.
 */
export function AccountsPanel() {
  const { t, locale } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [companies, setCompanies] = useState<CompanySignalsRow[]>([]);
  const [meta, setMeta] = useState<{
    encryptionConfigured: boolean;
    oauthConfigured: boolean;
    graphVersion: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [platform, setPlatform] = useState<SocialPlatform>('facebook_page');
  const [companyId, setCompanyId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [tone, setTone] = useState('');
  const [audience, setAudience] = useState('');
  const [facts, setFacts] = useState('');
  const [avoid, setAvoid] = useState('');
  const [token, setToken] = useState('');
  const [externalId, setExternalId] = useState('');
  const [created, setCreated] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetchAccounts();
      setAccounts(response.accounts);
      setMeta({
        encryptionConfigured: response.encryptionConfigured,
        oauthConfigured: response.oauthConfigured,
        graphVersion: response.graphVersion,
      });
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
    fetchCampaignSignals({ market: '', place: '' })
      .then((rows) => setCompanies(rows))
      .catch(() => setCompanies([]));
  }, [load]);

  /**
   * The OAuth route sends the browser back here with `connected=1` or with the code of the refusal.
   * The flag is read once, said in Arabic, and taken out of the address bar so a refresh does not
   * repeat a message about something that already happened.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const oauthError = params.get('oauth_error');
    if (connected === '1') setNotice(t('social.accounts.connected'));
    if (oauthError) setError(socialErrorText(t, { code: oauthError }));
    if (connected !== null || oauthError !== null) {
      params.delete('connected');
      params.delete('oauth_error');
      const rest = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
    }
  }, [t]);

  const create = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await saveAccount({
        platform,
        companyId: companyId || null,
        displayName: displayName || null,
        brandVoice: {
          tone: tone || undefined,
          audience: audience || undefined,
          facts: facts
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
          avoid: avoid
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
        },
      });
      setCreated(response.account.id);
      setNotice(t('social.accounts.saved'));
      await load();
    } catch (err) {
      throw new Error(socialErrorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const connect = async (id: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await connectAccount(id, token.trim(), externalId.trim());
      setToken('');
      setNotice(t('social.accounts.connected'));
      await load();
    } catch (err) {
      throw new Error(socialErrorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const startOauth = async (id: string) => {
    setError(null);
    try {
      const response = await oauthStart(id);
      window.location.href = response.url;
    } catch (err) {
      setError(socialErrorText(t, err));
    }
  };

  const disconnect = async (id: string) => {
    setBusy(true);
    try {
      await disconnectAccount(id);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-page-stack">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {meta && !meta.encryptionConfigured && <Alert tone="warning">{t('social.accounts.encryptionMissing')}</Alert>}

      <DataCard
        title={t('social.accounts.listTitle')}
        count={loading ? null : accounts.length}
        loading={loading}
        loadingRows={3}
        actions={
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            <span>{t('social.accounts.newTitle')}</span>
          </Button>
        }
        empty={
          !loading && accounts.length === 0 ? <EmptyState icon={Share2} title={t('social.accounts.empty')} /> : null
        }
      >
        <RecordList label={t('social.accounts.listTitle')}>
          {accounts.map((account) => (
            <RecordItem
              key={account.id}
              title={<bdi>{account.displayName || account.externalId || t('social.accounts.untitled')}</bdi>}
              detail={
                <>
                  {account.platform === 'facebook_page'
                    ? t('social.accounts.facebook')
                    : t('social.accounts.instagram')}
                  {account.companyId && account.companyName && (
                    <>
                      {' · '}
                      <ClientName
                        companyId={account.companyId}
                        name={account.companyName}
                        load={fetchCompanyCard}
                        className="hover:text-[var(--accent-text)] hover:underline"
                      />
                    </>
                  )}
                  {` · ${t('social.accounts.published')}: ${account.published ?? 0} · ${t('social.accounts.inbox')}: ${account.inbox ?? 0}`}
                </>
              }
              status={
                <StatusText tone={account.status === 'connected' ? 'success' : 'warning'}>
                  {account.status === 'connected'
                    ? t('social.accounts.connectedStatus')
                    : t('social.accounts.notConnected')}
                </StatusText>
              }
              actions={
                <>
                  {meta?.oauthConfigured && (
                    <Button size="sm" variant="secondary" onClick={() => void startOauth(account.id)}>
                      <Link2 className="w-4 h-4" />
                      {t('social.accounts.oauth')}
                    </Button>
                  )}
                  {account.hasToken ? (
                    <Button size="sm" variant="ghost" onClick={() => void disconnect(account.id)} loading={busy}>
                      <Unplug className="w-4 h-4" />
                      {t('social.accounts.disconnect')}
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => setCreated(account.id)}>
                      {t('social.accounts.connect')}
                    </Button>
                  )}
                </>
              }
            />
          ))}
        </RecordList>
      </DataCard>

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title={t('social.accounts.newTitle')}
        submitLabel={t('social.accounts.save')}
        submitDisabled={!displayName && !companyId}
        onSubmit={create}
      >
        <div className="crm-grid-2">
          <FormField label={t('social.accounts.platform')}>
            <Select value={platform} onValueChange={(value) => setPlatform(value as SocialPlatform)}>
              <option value="facebook_page">{t('social.accounts.facebook')}</option>
              <option value="instagram_business">{t('social.accounts.instagram')}</option>
            </Select>
          </FormField>
          <FormField label={t('social.accounts.company')}>
            <Select value={companyId} onValueChange={setCompanyId}>
              <option value="">{t('common.none')}</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name_ar ?? company.id}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('social.accounts.name')}>
            <Input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder={socialCopy(locale).accountExample}
            />
          </FormField>
          <FormField label={t('social.accounts.tone')}>
            <Input
              value={tone}
              onChange={(event) => setTone(event.target.value)}
              placeholder={t('social.accounts.toneHint')}
            />
          </FormField>
          <FormField label={t('social.accounts.audience')}>
            <Input
              value={audience}
              onChange={(event) => setAudience(event.target.value)}
              placeholder={t('social.accounts.audienceHint')}
            />
          </FormField>
        </div>
        <FormField label={t('social.accounts.facts')}>
          <Textarea
            rows={3}
            value={facts}
            onChange={(event) => setFacts(event.target.value)}
            placeholder={t('social.accounts.factsHint')}
          />
        </FormField>
        <FormField label={t('social.accounts.avoid')}>
          <Textarea
            rows={3}
            value={avoid}
            onChange={(event) => setAvoid(event.target.value)}
            placeholder={t('social.accounts.avoidHint')}
          />
        </FormField>
      </FormDialog>

      <FormDialog
        open={created !== null}
        onClose={() => setCreated(null)}
        title={t('social.accounts.connectTitle')}
        subtitle={t('social.accounts.tokenHint')}
        submitLabel={t('social.accounts.connectNow')}
        submitDisabled={!token || !externalId}
        onSubmit={() => (created ? connect(created) : undefined)}
      >
        <FormField label={t('social.accounts.externalId')}>
          <Input value={externalId} onChange={(event) => setExternalId(event.target.value)} placeholder="1234567890" />
        </FormField>
        <FormField label={t('social.accounts.token')}>
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="EAAG..."
          />
        </FormField>
        {meta && <p className="text-xs text-[var(--muted-foreground)]">Graph {meta.graphVersion}</p>}
      </FormDialog>
    </div>
  );
}
