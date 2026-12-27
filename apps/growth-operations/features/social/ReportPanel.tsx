import { Alert } from '@aqar/ui/layout';
import { FactsGrid, FilterCard, SectionCard, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { MonthField } from '@aqar/ui/month-field';
import { useI18n } from '@aqar/i18n';
import {
  fetchAccounts,
  fetchReport,
  syncAds,
  syncMetrics,
  type SocialAccount,
  type SocialReport,
} from './socialService';
import { socialErrorText } from './socialErrors';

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

  const published =
    report?.posts.filter((entry) => entry.status === 'published').reduce((sum, entry) => sum + entry.count, 0) ?? 0;
  const scheduled =
    report?.posts.filter((entry) => entry.status === 'scheduled').reduce((sum, entry) => sum + entry.count, 0) ?? 0;

  return (
    <div className="crm-page-stack">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <FilterCard
        label={t('social.report.title')}
        actions={
          <>
            <Button variant="secondary" loading={busy === 'metrics'} onClick={() => void pull()} disabled={!accountId}>
              <RefreshCw className="w-4 h-4" />
              {t('social.report.sync')}
            </Button>
            {adsEnabled && (
              <Button variant="ghost" loading={busy === 'ads'} onClick={() => void pullAds()} disabled={!adAccountId}>
                {t('social.report.ads')}
              </Button>
            )}
          </>
        }
      >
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
            <Input
              value={adAccountId}
              onChange={(event) => setAdAccountId(event.target.value)}
              placeholder="act_1234567890"
            />
          </FormField>
        )}
      </FilterCard>

      {report && (
        <>
          <SummaryGrid label={t('social.report.title')}>
            <SummaryCard label={t('social.report.publishedCount')} value={published} />
            <SummaryCard label={t('social.status.scheduled')} value={scheduled} />
            <SummaryCard label={t('social.report.reachLabel')} value={report.metrics.reach} />
            <SummaryCard label={t('social.report.waiting')} value={report.replies.waiting} />
          </SummaryGrid>
          <div className="crm-grid-2">
            <SectionCard title={t('social.report.posts')}>
              <FactsGrid
                items={report.posts.map((entry) => ({
                  label: `${t(`social.status.${entry.status}`)} · ${t(`social.formats.${entry.format}`)}`,
                  value: entry.count,
                }))}
              />
              {report.posts.length === 0 && (
                <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
              )}
            </SectionCard>
            <SectionCard title={t('social.report.replies')}>
              <FactsGrid
                items={[
                  { label: t('social.report.received'), value: report.replies.received },
                  { label: t('social.inbox.sent'), value: report.replies.sent },
                  {
                    label: t('social.report.median'),
                    value:
                      report.replies.median_minutes === null
                        ? t('common.none')
                        : Math.round(report.replies.median_minutes),
                  },
                ]}
              />
            </SectionCard>
            <SectionCard title={t('social.report.reach')}>
              <FactsGrid
                items={[
                  { label: t('social.report.impressions'), value: report.metrics.impressions },
                  { label: t('social.report.engagement'), value: report.metrics.engagements },
                  { label: t('social.report.days'), value: report.metrics.days },
                ]}
              />
            </SectionCard>
            <SectionCard
              title={t('social.report.adsTitle')}
              description={adsEnabled ? undefined : t('social.report.adsNotEnabled')}
            >
              <FactsGrid
                items={[
                  { label: t('social.report.spend'), value: (report.ads.spend_minor / 100).toFixed(2) },
                  { label: t('social.report.impressions'), value: report.ads.impressions },
                  { label: t('social.report.clicks'), value: report.ads.clicks },
                  { label: t('social.report.results'), value: report.ads.results },
                ]}
              />
            </SectionCard>
          </div>
          <SectionCard title={t('social.report.gapsTitle')}>
            <ul className="list-disc ps-[var(--space-5)] text-sm text-[var(--muted-foreground)]">
              {report.gaps.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          </SectionCard>
        </>
      )}
    </div>
  );
}
