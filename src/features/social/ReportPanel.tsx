import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, Select, StatusText } from '../../components/ui/Primitives';
import { MonthField } from '../../components/ui/MonthField';
import { useI18n } from '../../i18n/I18nContext';
import {
  fetchAccounts,
  fetchReport,
  syncAds,
  syncMetrics,
  type SocialAccount,
  type SocialReport,
} from '../../services/socialService';
import { socialErrorText } from './socialErrors';
import { SocialNotice } from './SocialNotice';

function lastMonth(): string {
  const now = new Date();
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  return previous.toISOString().slice(0, 7);
}

/**
 * The month, as it happened.
 *
 * Reach and engagement come from Meta for the account, the replies come from this workspace's own
 * inbox, and the ads are read from the ad account he names. What the report does not know, it says
 * out loud in `gaps`: per-post numbers, and the bookings that came from a post, are not in here.
 */
export function ReportPanel() {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [month, setMonth] = useState(lastMonth());
  const [adAccountId, setAdAccountId] = useState('');
  const [report, setReport] = useState<SocialReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adsEnabled, setAdsEnabled] = useState(false);

  useEffect(() => {
    fetchAccounts()
      .then((response) => {
        setAccounts(response.accounts);
        if (response.accounts[0]) setAccountId(response.accounts[0].id);
        // The server says which scopes this build asks Meta for; ads are off until it asks.
        setAdsEnabled((response.requiredScopes ?? []).includes('ads_read'));
      })
      .catch(() => setAccounts([]));
  }, []);

  const load = useCallback(async () => {
    if (!accountId) return;
    try {
      setReport(await fetchReport(accountId, month));
    } catch (err) {
      setError(socialErrorText(t, err));
    }
  }, [accountId, month, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const pull = async () => {
    if (!accountId) return;
    setBusy('metrics');
    setError(null);
    setNotice(null);
    try {
      const result = await syncMetrics(accountId, month);
      setNotice(`${t('social.report.pulled')}: ${result.days}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const pullAds = async () => {
    if (!accountId || !adAccountId) return;
    setBusy('ads');
    setError(null);
    try {
      const result = await syncAds(accountId, adAccountId, month);
      setNotice(`${t('social.report.adsPulled')}: ${result.campaigns}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const published = report?.posts.filter((entry) => entry.status === 'published').reduce((sum, entry) => sum + entry.count, 0) ?? 0;
  const scheduled = report?.posts.filter((entry) => entry.status === 'scheduled').reduce((sum, entry) => sum + entry.count, 0) ?? 0;

  return (
    <div className="section-stack">
      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {notice && <SocialNotice tone="success">{notice}</SocialNotice>}

      <Card className="card-anatomy">
        <CardHeader>
          <CardTitle>{t('social.report.title')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-4">
          <FormField label={t('social.calendar.account')}>
            <Select value={accountId} onValueChange={setAccountId}>
              <option value="">{t('common.none')}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.displayName ?? account.externalId ?? account.id}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('social.calendar.month')}>
            <MonthField value={month} onChange={setMonth} />
          </FormField>
          {adsEnabled && (
            <FormField label={t('social.report.adAccount')}>
              <Input value={adAccountId} onChange={(event) => setAdAccountId(event.target.value)} placeholder="act_1234567890" />
            </FormField>
          )}
          <div className="flex items-end gap-2">
            <Button variant="secondary" loading={busy === 'metrics'} onClick={() => void pull()} disabled={!accountId}>
              <RefreshCw className="w-4 h-4" />
              {t('social.report.sync')}
            </Button>
            {adsEnabled && (
              <Button variant="ghost" loading={busy === 'ads'} onClick={() => void pullAds()} disabled={!adAccountId}>
                {t('social.report.ads')}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {report && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{t('social.report.posts')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows text-sm">
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.publishedCount')}</span>
                <span className="font-medium">{published}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.status.scheduled')}</span>
                <span className="font-medium">{scheduled}</span>
              </div>
              {report.posts.map((entry) => (
                <div key={`${entry.status}-${entry.format}`} className="flex justify-between text-xs">
                  <span className="text-[var(--muted-foreground)]">
                    {t(`social.status.${entry.status}`)} · {t(`social.formats.${entry.format}`)}
                  </span>
                  <span>{entry.count}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{t('social.report.replies')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows text-sm">
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.received')}</span>
                <span className="font-medium">{report.replies.received}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.inbox.sent')}</span>
                <span className="font-medium">{report.replies.sent}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.waiting')}</span>
                <span className="font-medium">{report.replies.waiting}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.median')}</span>
                <span className="font-medium">
                  {report.replies.median_minutes === null ? t('common.none') : Math.round(report.replies.median_minutes)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{t('social.report.reach')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows text-sm">
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.reachLabel')}</span>
                <span className="font-medium">{report.metrics.reach}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.impressions')}</span>
                <span className="font-medium">{report.metrics.impressions}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.engagement')}</span>
                <span className="font-medium">{report.metrics.engagements}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.days')}</span>
                <span className="font-medium">{report.metrics.days}</span>
              </div>
            </CardContent>
          </Card>

          <Card className="card-anatomy">
            <CardHeader>
              <CardTitle>{t('social.report.adsTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="card-rows text-sm">
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.spend')}</span>
                <span className="font-medium">{(report.ads.spend_minor / 100).toFixed(2)}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.impressions')}</span>
                <span className="font-medium">{report.ads.impressions}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.clicks')}</span>
                <span className="font-medium">{report.ads.clicks}</span>
              </div>
              <div className="card-label">
                <span className="text-[var(--muted-foreground)]">{t('social.report.results')}</span>
                <span className="font-medium">{report.ads.results}</span>
              </div>
              {!adsEnabled && (
                <p className="pt-1 text-xs text-[var(--muted-foreground)]">{t('social.report.adsNotEnabled')}</p>
              )}
            </CardContent>
          </Card>

          <Card className="card-anatomy md:col-span-2">
            <CardHeader>
              <CardTitle>{t('social.report.gapsTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1 ps-5 text-sm text-[var(--muted-foreground)]">
                {report.gaps.map((gap) => (
                  <li key={gap}>{gap}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
