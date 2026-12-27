import { EmptyState, FormField, LoadingState } from '@aqar/ui/primitives';
import { Users } from 'lucide-react';
import { Badge, IconButton } from '@aqar/ui/controls';
import { Alert } from '@aqar/ui/layout';
import { DataPagination } from '@aqar/ui/data-workspace';
import {
  DataCard,
  RecordItem,
  RecordList,
  SectionCard,
  SplitLayout,
  SummaryLine,
  usePagedList,
} from '@aqar/ui/workspace';
import { useEffect, useMemo, useRef, useState } from 'react';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { Check, Plus, Send, Trash2, X } from 'lucide-react';
import { Button, Input, Select, StatusText, Textarea } from '@aqar/ui/primitives';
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
import { DEFAULT_SEND_POLICY, policyLine, type SendPolicySettings } from '../crm/sendPolicy';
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
  type AudienceScope,
  type CampaignStepInput,
  type CampaignSummary,
  type CompanySignalsRow,
  type IcpProfileRecord,
  type OfferSource,
} from './campaignService';
import { campaignCopy, campaignErrorText } from './campaignCopy';
import {
  campaignFormOf,
  EMPTY_STEP,
  emptyCampaignForm,
  listEdits,
  targetReach,
  type CampaignForm,
} from './campaignDraft';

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
 * The saved campaigns, and the composer behind "new campaign": who, what, and under which rules.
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
  const [composing, setComposing] = useState(false);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const scope = useScope();
  const header: AudienceScope = { market: scope.market, place: scope.place };
  // The market and place the composer's audience was drawn from. It changes only when a campaign
  // is started or opened, or on the owner's press, never by itself under an open campaign (BR-68).
  const [audience, setAudience] = useState<AudienceScope>(header);
  const listRequest = useRef(0);

  const loadCampaigns = async () => {
    const request = ++listRequest.current;
    try {
      const next = await fetchCampaigns({ market: scope.market, place: scope.place });
      if (request !== listRequest.current) return;
      setCampaigns(next);
      setCampaignsFailed(false);
    } catch {
      // The composer works without the list, so this is said beside it instead of closing the screen.
      if (request === listRequest.current) setCampaignsFailed(true);
    }
  };

  useEffect(() => {
    void loadCampaigns();
  }, [scope.market, scope.place]);

  const loadAudience = async (next: AudienceScope): Promise<CompanySignalsRow[]> => {
    const rows = await fetchCampaignSignals(next);
    setSignals(rows);
    setAudience(next);
    return rows;
  };
  const sameScope = (a: AudienceScope, b: AudienceScope) => a.market === b.market && a.place === b.place;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [nextSignals, nextProfiles, nextSources] = await Promise.all([
          fetchCampaignSignals(audience),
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
        icp: { ...profile, scope: audience },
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

  const fillForm = (form: CampaignForm, id: string | null, rows: CompanySignalsRow[] = signals) => {
    const suggested = rows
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

  const startNew = async () => {
    setError(null);
    setNotice(null);
    if (!sameScope(audience, header)) {
      setSaving(true);
      try {
        await loadAudience(header);
      } catch (err) {
        setError(campaignErrorText(err, locale, t('campaigns.loadFailed')));
        return;
      } finally {
        setSaving(false);
      }
    }
    fillForm(emptyCampaignForm(), null);
    setComposing(true);
  };

  const drawFromHeader = async () => {
    setError(null);
    setSaving(true);
    try {
      await loadAudience(header);
    } catch (err) {
      setError(campaignErrorText(err, locale, t('campaigns.loadFailed')));
    } finally {
      setSaving(false);
    }
  };

  const openDraft = async (id: string) => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const form = campaignFormOf(await fetchCampaign(id));
      // The draft is read against the audience it was drawn from, so none of its targets drop out.
      const rows = sameScope(form.scope, audience) ? signals : await loadAudience(form.scope);
      fillForm(form, id, rows);
      setComposing(true);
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
      setComposing(false);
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

  const leaveComposer = () => {
    setError(null);
    setNotice(null);
    setComposing(false);
  };

  const { rows, pagination } = usePagedList(campaigns);
  const targetPage = usePagedList(targetList, 15, campaignId);

  if (loading) {
    return (
      <div className="crm-page-stack">
        <PageHeader title={t('nav.campaigns')} />
        <LoadingState rows={6} />
      </div>
    );
  }

  const messages = (
    <>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
    </>
  );

  if (!composing) {
    return (
      <div className="crm-page-stack">
        <PageHeader
          title={t('nav.campaigns')}
          description={t('campaigns.neverSends')}
          actions={
            <Button onClick={() => void startNew()} disabled={saving}>
              <Plus aria-hidden="true" />
              <span>{copy.newCampaign}</span>
            </Button>
          }
        />
        {messages}
        <DataCard
          title={copy.savedTitle}
          count={campaignsFailed ? null : campaigns.length}
          error={campaignsFailed ? copy.savedFailed : null}
          onRetry={() => void loadCampaigns()}
          empty={
            campaigns.length === 0 && (scope.market || scope.place) ? (
              <EmptyState
                icon={Send}
                headingLevel={2}
                title={copy.noneHere}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setScope({ market: '', place: '' })}>
                    {copy.showAll}
                  </Button>
                }
              />
            ) : campaigns.length === 0 ? (
              <EmptyState icon={Send} title={copy.savedEmpty} />
            ) : null
          }
        >
          <RecordList label={copy.savedTitle}>
            {rows.map((campaign) => (
              <RecordItem
                key={campaign.id}
                title={<bdi>{campaign.name}</bdi>}
                detail={copy.counts(campaign.steps, campaign.targets)}
                status={
                  <StatusText tone={campaign.status === 'draft' ? 'neutral' : 'success'}>
                    {copy.status[campaign.status] ?? campaign.status}
                  </StatusText>
                }
                actions={
                  campaign.status === 'draft' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${copy.open}: ${campaign.name}`}
                      onClick={() => void openDraft(campaign.id)}
                      disabled={saving}
                    >
                      {copy.open}
                    </Button>
                  )
                }
              />
            ))}
          </RecordList>
        </DataCard>
        {!campaignsFailed && campaigns.length > 0 && <DataPagination {...pagination} locale={locale} />}
      </div>
    );
  }

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={campaignId ? name.trim() || t('campaigns.untitled') : copy.newCampaign}
        description={campaignId ? copy.editing(name.trim() || t('campaigns.untitled')) : t('campaigns.neverSends')}
        back={{ label: t('nav.campaigns'), onClick: leaveComposer }}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void saveDraft()} disabled={saving}>
              {t('campaigns.saveDraft')}
            </Button>
            <Button size="sm" onClick={() => void approve()} disabled={saving || targetList.length === 0}>
              <Send className="h-3.5 w-3.5" />
              <span>{t('campaigns.approve')}</span>
            </Button>
          </>
        }
      />
      {messages}

      <SplitLayout
        main={
          <>
            <SectionCard title={copy.basics}>
              <p className="crm-row text-xs text-[var(--muted-foreground)]">
                <span>
                  {!sameScope(audience, header)
                    ? copy.audienceOther
                    : audience.market || audience.place
                      ? copy.audienceHere
                      : copy.audienceAll}
                </span>
                {!sameScope(audience, header) && (
                  <Button size="sm" variant="secondary" onClick={() => void drawFromHeader()} disabled={saving}>
                    {copy.useHeader}
                  </Button>
                )}
              </p>
              <div className="crm-grid-3">
                <FormField label={t('campaigns.name')}>
                  <Input value={name} onChange={(event) => setName(event.target.value)} />
                </FormField>
                <FormField label={t('campaigns.country')}>
                  <Select value={countryCode} onChange={(event) => setCountryCode(event.target.value)}>
                    {COUNTRIES.map((country) => (
                      <option key={country.code} value={country.code}>
                        {t(country.labelKey)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t('campaigns.savedProfile')}>
                  <Select
                    value=""
                    onChange={(event) => {
                      const chosen = profiles.find((entry) => entry.id === event.target.value);
                      if (chosen) setProfile(chosen.profile);
                    }}
                  >
                    <option value="">{t('campaigns.pickProfile')}</option>
                    {profiles.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <div className="crm-row" data-align="end">
                <FormField label={t('campaigns.profileName')}>
                  <Input value={profileName} onChange={(event) => setProfileName(event.target.value)} />
                </FormField>
                <Button size="sm" variant="outline" onClick={() => void saveProfile()} disabled={!profileName.trim()}>
                  {t('campaigns.saveProfile')}
                </Button>
              </div>
            </SectionCard>

            <DataCard
              title={t('campaigns.targets')}
              description={t('campaigns.targetsHint')}
              count={targetList.length}
              empty={targetList.length === 0 ? <EmptyState icon={Users} title={t('common.noData')} /> : null}
              footer={
                <div className="crm-stack">
                  <Input
                    aria-label={t('campaigns.addPlaceholder')}
                    placeholder={t('campaigns.addPlaceholder')}
                    value={addQuery}
                    onChange={(event) => setAddQuery(event.target.value)}
                  />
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
                </div>
              }
            >
              <RecordList label={t('campaigns.targets')}>
                {targetPage.rows.map((entry) => (
                  <RecordItem
                    key={entry.row.id}
                    title={<bdi>{entry.row.name_ar}</bdi>}
                    detail={`${entry.row.region_label ?? '—'} · ${entry.row.property_type ?? '—'} · ${t(`campaigns.channels.${entry.channels[0] ?? 'call'}`)}`}
                    status={<Badge>{`${entry.verdict.tier} · ${entry.verdict.score}`}</Badge>}
                    actions={
                      <IconButton
                        label={t('campaigns.remove')}
                        onClick={() => setRemoved((current) => new Set(current).add(entry.row.id))}
                      >
                        <X aria-hidden="true" />
                      </IconButton>
                    }
                  />
                ))}
              </RecordList>
            </DataCard>
            {targetList.length > 0 && <DataPagination {...targetPage.pagination} locale={locale} />}

            <SectionCard
              title={t('campaigns.sequence')}
              actions={
                <Button size="sm" variant="outline" onClick={() => setSteps((current) => [...current, EMPTY_STEP])}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('campaigns.addStep')}</span>
                </Button>
              }
            >
              {steps.map((step, index) => (
                <div key={index} className="crm-inset">
                  <div className="crm-toolbar">
                    <span className="text-2xs text-[var(--muted-foreground)]">{`${t('campaigns.step')} ${index + 1}`}</span>
                    <Select
                      className="w-32"
                      aria-label={`${t('campaigns.stepChannel')} ${index + 1}`}
                      value={step.channel}
                      onChange={(event) =>
                        updateStep(index, { channel: event.target.value as CampaignStepInput['channel'] })
                      }
                    >
                      <option value="email">{t('campaigns.channels.email')}</option>
                      <option value="whatsapp">{t('campaigns.channels.whatsapp')}</option>
                      <option value="call">{t('campaigns.channels.call')}</option>
                    </Select>
                    <Select
                      className="w-32"
                      aria-label={`${t('campaigns.stepRegister')} ${index + 1}`}
                      value={step.register}
                      onChange={(event) =>
                        updateStep(index, { register: event.target.value as CampaignStepInput['register'] })
                      }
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
            </SectionCard>
          </>
        }
        aside={
          <>
            <SectionCard title={copy.audience}>
              <div className="crm-stack" data-space="tight">
                {(['A', 'B', 'C'] as const).map((tier) => (
                  <SummaryLine key={tier} label={t(`campaigns.tier${tier}`)} value={tierCounts[tier]} />
                ))}
              </div>
              <p className="text-sm font-semibold tabular-nums">{`${t('campaigns.total')}: ${targetList.length}`}</p>
            </SectionCard>
            <SectionCard title={t('campaigns.policy')}>
              <p className="text-xs leading-relaxed text-[var(--foreground)]">
                {policyLine(settings, countryCode, timezone, locale)}
              </p>
              <div className="crm-grid-2">
                <FormField label={t('campaigns.windowStart')}>
                  <Input
                    value={settings.windowStart}
                    onChange={(event) => setSettings((current) => ({ ...current, windowStart: event.target.value }))}
                  />
                </FormField>
                <FormField label={t('campaigns.windowEnd')}>
                  <Input
                    value={settings.windowEnd}
                    onChange={(event) => setSettings((current) => ({ ...current, windowEnd: event.target.value }))}
                  />
                </FormField>
                <FormField label={t('campaigns.dailyCap')}>
                  <Input
                    type="number"
                    value={settings.steadyDailyCap}
                    onChange={(event) =>
                      setSettings((current) => ({ ...current, steadyDailyCap: Number(event.target.value) }))
                    }
                  />
                </FormField>
                <FormField label={t('campaigns.followUpDays')}>
                  <Input
                    type="number"
                    value={settings.followUpMinDays}
                    onChange={(event) =>
                      setSettings((current) => ({ ...current, followUpMinDays: Number(event.target.value) }))
                    }
                  />
                </FormField>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {`${t('campaigns.targets')}: ${targetList.length} · ${t('campaigns.readinessAtSend')}`}
              </p>
            </SectionCard>
            <SectionCard title={t('campaigns.offer')} description={t('campaigns.offerZero')}>
              <div className="flex flex-wrap items-end gap-[var(--space-3)]">
                <FormField label={t('campaigns.offerPercent')}>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={offerPercent}
                    onChange={(event) => setOfferPercent(Number(event.target.value))}
                  />
                </FormField>
                <FormField label={t('campaigns.offerRationale')}>
                  <Textarea
                    rows={2}
                    value={offerRationale}
                    onChange={(event) => setOfferRationale(event.target.value)}
                  />
                </FormField>
              </div>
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
                        <span className="block w-fit text-2xs text-[var(--muted-foreground)]" dir="ltr">
                          {`${source.amount_min ?? '—'}${source.amount_max ? `–${source.amount_max}` : ''} ${source.currency ?? ''}`}
                          {citable ? ` · ${source.source_url}` : ` · ${t('campaigns.noSource')}`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </SectionCard>
          </>
        }
      />
    </div>
  );
}
