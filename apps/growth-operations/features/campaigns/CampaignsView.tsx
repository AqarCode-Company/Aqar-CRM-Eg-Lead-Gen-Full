import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Send, Trash2, X } from 'lucide-react';
import { Button, Card, Input, Select, StatusText, Textarea } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { useI18n } from '@aqar/i18n';
import {
  DEFAULT_ICP,
  channelsFor,
  isInTargetList,
  parseGoogleSignals,
  scoreCompany,
  type IcpProfile,
} from '../crm/icp';
import {
  DEFAULT_SEND_POLICY,
  policyLine,
  type SendPolicySettings,
} from '../crm/sendPolicy';
import {
  approveCampaign,
  fetchCampaign,
  fetchCampaigns,
  fetchCampaignSignals,
  fetchIcpProfiles,
  fetchOfferSources,
  MAX_CAMPAIGN_TARGETS,
  saveCampaign,
  saveIcpProfile,
  type CampaignStepInput,
  type CampaignSummary,
  type CompanySignalsRow,
  type IcpProfileRecord,
  type OfferSource,
} from './campaignService';
import { campaignCopy, campaignErrorText } from './campaignCopy';
import { campaignFormOf, EMPTY_STEP, emptyCampaignForm, listEdits, targetReach, type CampaignForm } from './campaignDraft';

const COUNTRIES = [
  { code: 'EG', timezone: 'Africa/Cairo', labelKey: 'campaigns.countryEG' },
  { code: 'SA', timezone: 'Asia/Riyadh', labelKey: 'campaigns.countrySA' },
];

function phoneUsable(phone: string | null): boolean {
  return (phone ?? '').replace(/\D+/g, '').length >= 7;
}

function signalsOf(row: CompanySignalsRow) {
  return {
    propertyType: row.property_type,
    regionLabel: row.region_label,
    websiteStatus: row.website_status ?? 'unknown',
    hasWebsite: Boolean(row.website),
    phoneUsable: phoneUsable(row.phone),
    email: row.email,
    ...parseGoogleSignals(row.notes),
  };
}

/**
 * The composer: who, what, and under which rules.
 *
 * The target list is scored with the same module the tests use, the policy line is the same rule
 * the queue enforces, and the approve button is the only thing that turns a draft into a campaign.
 * Nothing is sent from here: an approved campaign fills the queue his email agent drains.
 */
export function CampaignsView() {
  const { t, locale } = useI18n();
  const copy = campaignCopy(locale);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [campaignsFailed, setCampaignsFailed] = useState(false);
  const [signals, setSignals] = useState<CompanySignalsRow[]>([]);
  const [profiles, setProfiles] = useState<IcpProfileRecord[]>([]);
  const [sources, setSources] = useState<OfferSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profile, setProfile] = useState<IcpProfile>(DEFAULT_ICP);
  const [countryCode, setCountryCode] = useState('EG');
  const [settings, setSettings] = useState<SendPolicySettings>(DEFAULT_SEND_POLICY);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [addQuery, setAddQuery] = useState('');
  const [steps, setSteps] = useState<CampaignStepInput[]>([EMPTY_STEP]);
  const [offerPercent, setOfferPercent] = useState(0);
  const [offerRationale, setOfferRationale] = useState('');
  const [offerSourceIds, setOfferSourceIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [campaignId, setCampaignId] = useState<string | null>(null);

  const loadCampaigns = async () => {
    try {
      setCampaigns(await fetchCampaigns());
      setCampaignsFailed(false);
    } catch {
      // The composer works without the list, so this is said beside it instead of closing the screen.
      setCampaignsFailed(true);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void loadCampaigns();
    void (async () => {
      try {
        const [nextSignals, nextProfiles, nextSources] = await Promise.all([
          fetchCampaignSignals(),
          fetchIcpProfiles(),
          fetchOfferSources(),
        ]);
        if (cancelled) return;
        setSignals(nextSignals);
        setProfiles(nextProfiles);
        setSources(nextSources);
      } catch (err) {
        if (!cancelled) setError(campaignErrorText(err, locale, t('campaigns.loadFailed')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  const timezone = COUNTRIES.find((country) => country.code === countryCode)?.timezone ?? 'Africa/Cairo';

  const scored = useMemo(
    () =>
      signals.map((row) => {
        const signalsForRow = signalsOf(row);
        const verdict = scoreCompany(signalsForRow, profile);
        return { row, verdict, channels: channelsFor(signalsForRow) };
      }),
    [signals, profile],
  );

  const targetList = useMemo(
    () =>
      scored
        .filter((entry) => !entry.verdict.excluded)
        .filter((entry) => isInTargetList(entry.verdict, profile) || added.has(entry.row.id))
        .filter((entry) => !removed.has(entry.row.id))
        .sort((a, b) => b.verdict.score - a.verdict.score),
    [scored, profile, added, removed],
  );

  const addCandidates = useMemo(() => {
    const query = addQuery.trim();
    if (query.length < 2) return [];
    return scored
      .filter((entry) => !entry.verdict.excluded)
      .filter((entry) => !targetList.some((target) => target.row.id === entry.row.id))
      .filter((entry) => (entry.row.name_ar ?? '').includes(query))
      .slice(0, 8);
  }, [scored, addQuery, targetList]);

  const tierCounts = useMemo(() => {
    const counts = { A: 0, B: 0, C: 0 };
    for (const entry of targetList) counts[entry.verdict.tier] += 1;
    return counts;
  }, [targetList]);

  const updateStep = (index: number, patch: Partial<CampaignStepInput>) => {
    setSteps((current) => current.map((step, position) => (position === index ? { ...step, ...patch } : step)));
  };

  const saveDraft = async (): Promise<string | null> => {
    setError(null);
    setNotice(null);
    // Over the limit the save is refused rather than quietly cut: an audience that is not the one
    // on screen must never be persisted as if it were.
    if (targetList.length > MAX_CAMPAIGN_TARGETS) {
      setError(t('campaigns.tooManyTargets'));
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        id: campaignId ?? undefined,
        name: name.trim() || t('campaigns.untitled'),
        countryCode,
        timezone,
        icp: profile,
        settings,
        offer: { percent: offerPercent, rationale: offerRationale.trim(), sourceIds: [...offerSourceIds] },
        steps,
        targets: targetList.map((entry) => ({
          companyId: entry.row.id,
          ...targetReach(entry.channels, entry.row),
          tier: entry.verdict.tier,
          score: entry.verdict.score,
          reasons: entry.verdict.reasons,
        })),
      };
      const saved = await saveCampaign(payload);
      setCampaignId(saved.id);
      setNotice(t('campaigns.saved'));
      void loadCampaigns();
      return saved.id;
    } catch (err) {
      setError(campaignErrorText(err, locale, t('campaigns.saveFailed')));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const fillForm = (form: CampaignForm, id: string | null) => {
    const suggested = signals
      .filter((row) => {
        const verdict = scoreCompany(signalsOf(row), form.profile);
        return !verdict.excluded && isInTargetList(verdict, form.profile);
      })
      .map((row) => row.id);
    const edits = id ? listEdits(suggested, form.targetIds) : { added: new Set<string>(), removed: new Set<string>() };
    setCampaignId(id);
    setName(form.name);
    setCountryCode(form.countryCode);
    setProfile(form.profile);
    setSettings(form.settings);
    setSteps(form.steps);
    setOfferPercent(form.offer.percent);
    setOfferRationale(form.offer.rationale);
    setOfferSourceIds(new Set(form.offer.sourceIds));
    setAdded(edits.added);
    setRemoved(edits.removed);
    setAddQuery('');
  };

  const startNew = () => {
    setError(null);
    setNotice(null);
    fillForm(emptyCampaignForm(), null);
  };

  const openDraft = async (id: string) => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      fillForm(campaignFormOf(await fetchCampaign(id)), id);
      setNotice(copy.opened);
    } catch (err) {
      setError(campaignErrorText(err, locale, t('campaigns.loadFailed')));
    } finally {
      setSaving(false);
    }
  };

  const approve = async () => {
    const id = await saveDraft();
    if (!id) return;
    setSaving(true);
    try {
      await approveCampaign(id);
      // An approved campaign is not edited, so the form lets go of it. Left as it was, the next
      // save would be refused, and a copy of the same audience would be one press away.
      fillForm(emptyCampaignForm(), null);
      setNotice(t('campaigns.approved'));
      void loadCampaigns();
    } catch (err) {
      setError(campaignErrorText(err, locale, t('campaigns.approveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const saveProfile = async () => {
    try {
      const saved = await saveIcpProfile({ name: profileName.trim(), profile });
      setProfiles((current) => [saved, ...current.filter((entry) => entry.id !== saved.id)]);
      setProfileName('');
      setNotice(t('campaigns.profileSaved'));
    } catch (err) {
      setError(campaignErrorText(err, locale, t('campaigns.saveFailed')));
    }
  };

  if (loading) return <Card className="p-[var(--space-6)] text-sm text-[var(--muted-foreground)]">{t('common.loading')}</Card>;

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('nav.campaigns')} />

      <Card className="crm-panel">
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
          <h2 className="text-sm font-semibold">{copy.savedTitle}</h2>
          <Button size="sm" variant="outline" onClick={startNew} disabled={saving}>
            <Plus className="h-3.5 w-3.5" />
            <span>{copy.newCampaign}</span>
          </Button>
        </div>
        {campaignsFailed ? (
          <div role="alert" className="flex flex-wrap items-center gap-[var(--space-2)] text-xs text-[var(--error-text)]">
            <span>{copy.savedFailed}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadCampaigns()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : campaigns.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{copy.savedEmpty}</p>
        ) : (
          <ul aria-label={copy.savedTitle} className="max-h-72 overflow-auto divide-y divide-[var(--border)]">
            {campaigns.map((campaign) => (
              <li
                key={campaign.id}
                aria-current={campaign.id === campaignId ? 'true' : undefined}
                className="flex flex-wrap items-center justify-between gap-[var(--space-2)] py-[var(--space-2)] text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{campaign.name}</div>
                  <div className="text-2xs text-[var(--muted-foreground)]">{copy.counts(campaign.steps, campaign.targets)}</div>
                </div>
                <div className="crm-row" data-wrap="false">
                  <StatusText tone={campaign.status === 'draft' ? 'neutral' : 'success'}>
                    {copy.status[campaign.status] ?? campaign.status}
                  </StatusText>
                  {campaign.status === 'draft' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${copy.open}: ${campaign.name}`}
                      onClick={() => void openDraft(campaign.id)}
                      disabled={saving || campaign.id === campaignId}
                    >
                      {copy.open}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="crm-panel">
        <div className="crm-grid-3">
          <label className="text-xs text-[var(--muted-foreground)]">
            {t('campaigns.name')}
            <Input className="mt-[var(--space-1)] w-full" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="text-xs text-[var(--muted-foreground)]">
            {t('campaigns.country')}
            <Select className="mt-[var(--space-1)] w-full" value={countryCode} onChange={(event) => setCountryCode(event.target.value)}>
              {COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>{t(country.labelKey)}</option>
              ))}
            </Select>
          </label>
          <label className="text-xs text-[var(--muted-foreground)]">
            {t('campaigns.savedProfile')}
            <Select
              className="mt-[var(--space-1)] w-full"
              value=""
              onChange={(event) => {
                const chosen = profiles.find((entry) => entry.id === event.target.value);
                if (chosen) setProfile(chosen.profile);
              }}
            >
              <option value="">{t('campaigns.pickProfile')}</option>
              {profiles.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </Select>
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-[var(--space-2)]">
          <label className="flex-1 text-xs text-[var(--muted-foreground)]">
            {t('campaigns.profileName')}
            <Input className="mt-[var(--space-1)] w-full" value={profileName} onChange={(event) => setProfileName(event.target.value)} />
          </label>
          <Button size="sm" variant="outline" onClick={() => void saveProfile()} disabled={!profileName.trim()}>
            {t('campaigns.saveProfile')}
          </Button>
        </div>
        <div className="flex flex-wrap gap-[var(--space-2)] text-2xs text-[var(--muted-foreground)]">
          <span>{`${t('campaigns.tierA')}: ${tierCounts.A}`}</span>
          <span>{`${t('campaigns.tierB')}: ${tierCounts.B}`}</span>
          <span>{`${t('campaigns.tierC')}: ${tierCounts.C}`}</span>
          <span>{`${t('campaigns.total')}: ${targetList.length}`}</span>
        </div>
      </Card>

      <Card className="crm-panel">
        <div className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-3)] gap-y-[var(--space-1)]">
          <h2 className="text-sm font-semibold">{t('campaigns.targets')}</h2>
          <span className="text-2xs text-[var(--muted-foreground)]">{t('campaigns.targetsHint')}</span>
        </div>
        <div className="crm-row" data-wrap="false" data-align="stretch">
          <Input
            className="flex-1"
            aria-label={t('campaigns.addPlaceholder')}
            placeholder={t('campaigns.addPlaceholder')}
            value={addQuery}
            onChange={(event) => setAddQuery(event.target.value)}
          />
        </div>
        {addCandidates.length > 0 && (
          <div className="rounded-[var(--radius)] border border-[var(--border)] divide-y divide-[var(--border)]">
            {addCandidates.map((entry) => (
              <button
                key={entry.row.id}
                type="button"
                className="flex w-full items-center justify-between gap-[var(--space-2)] px-[var(--space-3)] py-[var(--space-2)] text-start text-xs hover:bg-[var(--muted)]"
                onClick={() => {
                  setAdded((current) => new Set(current).add(entry.row.id));
                  setRemoved((current) => {
                    const next = new Set(current);
                    next.delete(entry.row.id);
                    return next;
                  });
                  setAddQuery('');
                }}
              >
                <span>{entry.row.name_ar}</span>
                <Plus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              </button>
            ))}
          </div>
        )}
        <div className="max-h-72 overflow-auto divide-y divide-[var(--border)]">
          {targetList.slice(0, 60).map((entry) => (
            <div key={entry.row.id} className="flex items-center justify-between gap-[var(--space-2)] py-[var(--space-2)] text-xs">
              <div className="min-w-0">
                <div className="truncate font-medium">{entry.row.name_ar}</div>
                <div className="text-2xs text-[var(--muted-foreground)]">
                  {`${entry.row.region_label ?? '—'} · ${entry.row.property_type ?? '—'} · ${t(`campaigns.channels.${entry.channels[0] ?? 'call'}`)}`}
                </div>
              </div>
              <div className="crm-row" data-wrap="false">
                <span className="rounded-full bg-[var(--muted)] px-[var(--space-2)] py-[calc(var(--space-1)/2)] text-2xs">{`${entry.verdict.tier} · ${entry.verdict.score}`}</span>
                <button
                  type="button"
                  aria-label={t('campaigns.remove')}
                  className="rounded-[var(--radius-xs)] p-[var(--space-1)] text-[var(--muted-foreground)] hover:text-[var(--error-text)]"
                  onClick={() =>
                    setRemoved((current) => {
                      const next = new Set(current);
                      next.add(entry.row.id);
                      return next;
                    })
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="crm-panel">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{t('campaigns.sequence')}</h2>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setSteps((current) => [...current, EMPTY_STEP])
            }
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('campaigns.addStep')}</span>
          </Button>
        </div>
        {steps.map((step, index) => (
          <div key={index} className="crm-inset">
            <div className="crm-toolbar">
              <span className="text-2xs text-[var(--muted-foreground)]">{`${t('campaigns.step')} ${index + 1}`}</span>
              <Select
                className="w-32"
                aria-label={`${t('campaigns.stepChannel')} ${index + 1}`}
                value={step.channel}
                onChange={(event) => updateStep(index, { channel: event.target.value as CampaignStepInput['channel'] })}
              >
                <option value="email">{t('campaigns.channels.email')}</option>
                <option value="whatsapp">{t('campaigns.channels.whatsapp')}</option>
                <option value="call">{t('campaigns.channels.call')}</option>
              </Select>
              <Select
                className="w-32"
                aria-label={`${t('campaigns.stepRegister')} ${index + 1}`}
                value={step.register}
                onChange={(event) => updateStep(index, { register: event.target.value as CampaignStepInput['register'] })}
              >
                <option value="casual">{t('campaigns.registerCasual')}</option>
                <option value="formal">{t('campaigns.registerFormal')}</option>
              </Select>
              <label className="flex items-center gap-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
                {t('campaigns.waitDays')}
                <Input
                  className="w-16"
                  type="number"
                  min={0}
                  value={step.waitDays}
                  onChange={(event) => updateStep(index, { waitDays: Number(event.target.value) })}
                />
              </label>
              {steps.length > 1 && (
                <button
                  type="button"
                  data-toolbar-end
                  aria-label={t('common.delete')}
                  className="rounded-[var(--radius-xs)] p-[var(--space-1)] text-[var(--muted-foreground)] hover:text-[var(--error-text)]"
                  onClick={() => setSteps((current) => current.filter((_, position) => position !== index))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Input
              aria-label={`${t('campaigns.subject')} ${index + 1}`}
              placeholder={t('campaigns.subject')}
              value={step.subject}
              onChange={(event) => updateStep(index, { subject: event.target.value })}
            />
            <Textarea
              rows={3}
              aria-label={`${t('campaigns.body')} ${index + 1}`}
              placeholder={t('campaigns.body')}
              value={step.body}
              onChange={(event) => updateStep(index, { body: event.target.value })}
            />
          </div>
        ))}
      </Card>

      <Card className="crm-panel">
        <h2 className="text-sm font-semibold">{t('campaigns.offer')}</h2>
        <div className="flex flex-wrap items-end gap-[var(--space-3)]">
          <label className="text-xs text-[var(--muted-foreground)]">
            {t('campaigns.offerPercent')}
            <Input
              className="mt-[var(--space-1)] w-24"
              type="number"
              min={0}
              max={100}
              value={offerPercent}
              onChange={(event) => setOfferPercent(Number(event.target.value))}
            />
          </label>
          <label className="flex-1 text-xs text-[var(--muted-foreground)]">
            {t('campaigns.offerRationale')}
            <Textarea
              className="mt-[var(--space-1)]"
              rows={2}
              value={offerRationale}
              onChange={(event) => setOfferRationale(event.target.value)}
            />
          </label>
        </div>
        <p className="text-2xs text-[var(--muted-foreground)]">{t('campaigns.offerZero')}</p>
        <div className="crm-stack">
          <p className="text-2xs font-medium text-[var(--muted-foreground)]">{t('campaigns.offerSources')}</p>
          {sources.length === 0 && <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>}
          {sources.map((source) => {
            const citable = /^https?:\/\//i.test(source.source_url ?? '');
            return (
            <button
              key={source.id}
              type="button"
              aria-pressed={offerSourceIds.has(source.id)}
              disabled={!citable}
              className={`flex w-full items-start gap-[var(--space-2)] rounded-[var(--radius)] border p-[var(--space-2)] text-start text-xs ${
                offerSourceIds.has(source.id)
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                  : 'border-[var(--border)]'
              } ${citable ? '' : 'opacity-60'}`}
              onClick={() =>
                setOfferSourceIds((current) => {
                  const next = new Set(current);
                  if (next.has(source.id)) next.delete(source.id);
                  else next.add(source.id);
                  return next;
                })
              }
            >
              <span className="mt-[calc(var(--space-1)/2)] inline-flex h-4 w-4 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--border)]">
                {offerSourceIds.has(source.id) ? <Check className="h-3 w-3 text-[var(--accent-text)]" /> : null}
              </span>
              <span className="min-w-0">
                <span className="font-medium">{source.competitor}</span>
                {source.package_name ? ` · ${source.package_name}` : ''}
                <span className="block text-2xs text-[var(--muted-foreground)]" dir="ltr">
                  {`${source.amount_min ?? '—'}${source.amount_max ? `–${source.amount_max}` : ''} ${source.currency ?? ''}`}
                  {citable ? ` · ${source.source_url}` : ` · ${t('campaigns.noSource')}`}
                </span>
              </span>
            </button>
            );
          })}
        </div>
      </Card>

      <Card className="crm-panel">
        <h2 className="text-sm font-semibold">{t('campaigns.policy')}</h2>
        <p className="text-xs leading-relaxed text-[var(--foreground)]">{policyLine(settings, countryCode, timezone, locale)}</p>
        <div className="crm-grid-4">
          <label className="text-2xs text-[var(--muted-foreground)]">
            {t('campaigns.windowStart')}
            <Input
              className="mt-[var(--space-1)] w-full"
              value={settings.windowStart}
              onChange={(event) => setSettings((current) => ({ ...current, windowStart: event.target.value }))}
            />
          </label>
          <label className="text-2xs text-[var(--muted-foreground)]">
            {t('campaigns.windowEnd')}
            <Input
              className="mt-[var(--space-1)] w-full"
              value={settings.windowEnd}
              onChange={(event) => setSettings((current) => ({ ...current, windowEnd: event.target.value }))}
            />
          </label>
          <label className="text-2xs text-[var(--muted-foreground)]">
            {t('campaigns.dailyCap')}
            <Input
              className="mt-[var(--space-1)] w-full"
              type="number"
              value={settings.steadyDailyCap}
              onChange={(event) =>
                setSettings((current) => ({ ...current, steadyDailyCap: Number(event.target.value) }))
              }
            />
          </label>
          <label className="text-2xs text-[var(--muted-foreground)]">
            {t('campaigns.followUpDays')}
            <Input
              className="mt-[var(--space-1)] w-full"
              type="number"
              value={settings.followUpMinDays}
              onChange={(event) =>
                setSettings((current) => ({ ...current, followUpMinDays: Number(event.target.value) }))
              }
            />
          </label>
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">
          {`${t('campaigns.targets')}: ${targetList.length} · ${t('campaigns.readinessAtSend')}`}
        </p>
        {error && (
          <p role="alert" className="text-xs text-[var(--error-text)]">
            {error}
          </p>
        )}
        {campaignId && (
          <p className="text-2xs text-[var(--muted-foreground)]">{copy.editing(name.trim() || t('campaigns.untitled'))}</p>
        )}
        {notice && <p role="status" className="text-xs text-[var(--accent-text)]">{notice}</p>}
        <div className="crm-row">
          <Button variant="outline" size="sm" onClick={() => void saveDraft()} disabled={saving}>
            {t('campaigns.saveDraft')}
          </Button>
          <Button size="sm" onClick={() => void approve()} disabled={saving || targetList.length === 0}>
            <Send className="h-3.5 w-3.5" />
            <span>{t('campaigns.approve')}</span>
          </Button>
          <span className="text-2xs text-[var(--muted-foreground)]">{t('campaigns.neverSends')}</span>
        </div>
      </Card>
    </div>
  );
}
