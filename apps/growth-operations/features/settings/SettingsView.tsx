import React, { useEffect, useState } from 'react';
import { CardTitle } from '@aqar/ui/primitives';
import { Copy, KeyRound, Plus, RefreshCw, ShieldOff } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { TabNav } from '@aqar/ui/tab-nav';
import { Form } from '@aqar/ui/form';
import { formatAppError } from '@aqar/shared-utils';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatDateTime } from '@aqar/ui/formatting';
import {
  createCountry,
  createPipelineStage,
  createRegion,
  createSector,
  createSource,
  createTag,
  updateWorkspacePreferences,
} from '../crm/crmService';
import {
  listApiTokens,
  mintApiToken,
  revokeApiToken,
  type ApiToken,
} from '../crm/assistantService';
import { ensureWorkspaceAndSeed } from '../crm/seedService';
import { API_TOKEN_SCOPES, type ApiTokenScope } from '../crm/apiTokenScopes';
import type {
  ReferenceDataBundle,
  RegionLevel,
  StageOutcomeType,
  Workspace,
} from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { PageHeader } from '@aqar/ui/layout';
import {
  Button,
  Card,
  Checkbox,
  Dialog,
  FormField,
  Input,
  Select,
  StatusText,
} from '@aqar/ui/primitives';

type SettingsTab = 'general' | 'sectors' | 'locations' | 'stages' | 'sourcesTags' | 'tokens';

interface SettingsViewProps {
  workspace: Workspace;
  refs: ReferenceDataBundle;
  onWorkspaceUpdated: (ws: Workspace) => void;
  onRefsChanged: () => Promise<void>;
}

export function SettingsView({
  workspace,
  refs,
  onWorkspaceUpdated,
  onRefsChanged,
}: SettingsViewProps) {
  const { user } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const { showToast } = useToast();

  const [tab, setTab] = useState<SettingsTab>('general');
  const [busy, setBusy] = useState(false);

  // General prefs
  // The workspace row can come back with a stringified null for an owner name that
  // was never set, which used to render the literal word "null" in the field.
  const [ownerName, setOwnerName] = useState(() => {
    const value = workspace.ownerName;
    return value && value !== 'null' && value !== 'undefined' ? value : '';
  });
  const [prefLocale, setPrefLocale] = useState<'ar' | 'en'>(workspace.locale);
  const [timezone, setTimezone] = useState(workspace.timezone);
  const [pageSize, setPageSize] = useState(workspace.pageSize);

  // New Sector
  const [secCode, setSecCode] = useState('');
  const [secAr, setSecAr] = useState('');
  const [secEn, setSecEn] = useState('');

  // New Country / Region
  const [ctrCode, setCtrCode] = useState('');
  const [ctrAr, setCtrAr] = useState('');
  const [ctrEn, setCtrEn] = useState('');
  const [ctrCurrency, setCtrCurrency] = useState('AED');
  const [ctrCalling, setCtrCalling] = useState('+971');
  const [ctrTz, setCtrTz] = useState('Asia/Dubai');

  const [regCountryId, setRegCountryId] = useState(refs.countries[0]?.id ?? '');
  const [regLevel, setRegLevel] = useState<RegionLevel>('city');
  const [regParentId, setRegParentId] = useState('');
  const [regAr, setRegAr] = useState('');
  const [regEn, setRegEn] = useState('');

  // Pipeline Stages
  const [stageSectorId, setStageSectorId] = useState(refs.sectors[0]?.id ?? '');
  const [stgCode, setStgCode] = useState('');
  const [stgAr, setStgAr] = useState('');
  const [stgEn, setStgEn] = useState('');
  const [stgPos, setStgPos] = useState('9');
  const [stgOutcome, setStgOutcome] = useState<StageOutcomeType>('open');

  // Sources & Tags
  const [srcCode, setSrcCode] = useState('');
  const [srcAr, setSrcAr] = useState('');
  const [srcEn, setSrcEn] = useState('');
  const [tagAr, setTagAr] = useState('');
  const [tagEn, setTagEn] = useState('');

  // API Tokens
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [tokenLabel, setTokenLabel] = useState('');
  const [tokenScopes, setTokenScopes] = useState<ApiTokenScope[]>(['companies:read']);
  const [createdPlaintextToken, setCreatedPlaintextToken] = useState<string | null>(null);
  const [tokenRequestGuard] = useState(createRequestSequenceGuard);

  useEffect(() => {
    if (!user) {
      setTokens([]);
      return;
    }
    const requestId = tokenRequestGuard.begin();
    void listApiTokens()
      .then((result) => {
        if (tokenRequestGuard.isCurrent(requestId)) setTokens(result.tokens);
      })
      .catch((err) => {
        if (tokenRequestGuard.isCurrent(requestId)) {
          showToast(formatAppError(err, locale), 'error');
        }
      });
    return () => tokenRequestGuard.invalidate();
  }, [user?.uid]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await updateWorkspacePreferences(user.uid, user.email || user.uid, {
        ownerName: ownerName.trim() || 'Owner',
        locale: prefLocale,
        timezone,
        pageSize,
      });
      setLocale(prefLocale);
      onWorkspaceUpdated({
        ...workspace,
        ownerName: ownerName.trim() || 'Owner',
        locale: prefLocale,
        timezone,
        pageSize,
      });
      showToast(locale === 'ar' ? 'تم حفظ الإعدادات' : 'Settings saved');
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReseed = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await ensureWorkspaceAndSeed(
        user.uid,
        user.email || 'owner@aqarcode.local',
        user.displayName || 'Owner',
        true,
      );
      await onRefsChanged();
      showToast(locale === 'ar' ? 'تم تحديث البيانات المرجعية' : 'Reference data refreshed');
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || tokenScopes.length === 0) return;
    setBusy(true);
    try {
      const res = await mintApiToken(tokenLabel, tokenScopes);
      setCreatedPlaintextToken(res.token);
      setTokenLabel('');
      setTokens((await listApiTokens()).tokens);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleScope = (scope: ApiTokenScope) => {
    setTokenScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />

      {/* Tabs: same tray-and-pill primitive as company detail */}
      <TabNav
        ariaLabel={t('settings.title')}
        activeTab={tab}
        onChange={(id) => setTab(id as SettingsTab)}
        tabs={[
          { id: 'general', label: t('settings.tabs.general') },
          { id: 'sectors', label: t('settings.tabs.sectors') },
          { id: 'locations', label: t('settings.tabs.locations') },
          { id: 'stages', label: t('settings.tabs.stages') },
          { id: 'sourcesTags', label: t('settings.tabs.sourcesTags') },
          { id: 'tokens', label: t('settings.tabs.tokens') },
        ]}
      />

      {/* General */}
      {tab === 'general' && (
        <Card className="crm-panel max-w-xl">
          <Form onSubmit={(e) => void handleSavePrefs(e)} className="crm-form-rows">
            <FormField label={locale === 'ar' ? 'اسم المالك' : 'Owner Display Name'}>
              <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
            </FormField>

            <FormField label={t('common.language')}>
              <Select
                value={prefLocale}
                onChange={(e) => setPrefLocale(e.target.value as 'ar' | 'en')}
              >
                <option value="ar">{t('common.arabic')}</option>
                <option value="en">{t('common.english')}</option>
              </Select>
            </FormField>

            <FormField label={t('settings.timezone')}>
              <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                <option value="Africa/Cairo">Africa/Cairo (UTC+2)</option>
                <option value="Asia/Riyadh">Asia/Riyadh (UTC+3)</option>
                <option value="Asia/Dubai">Asia/Dubai (UTC+4)</option>
                <option value="UTC">UTC</option>
              </Select>
            </FormField>

            <FormField label={t('settings.pageSize')}>
              <Select
                value={String(pageSize)}
                onChange={(e) => setPageSize(Number(e.target.value))}
              >
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </Select>
            </FormField>

            <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] pt-[var(--space-2)] border-t border-[var(--border)]">
              <Button
                variant="secondary"
                size="sm"
                type="button"
                loading={busy}
                onClick={() => void handleReseed()}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('settings.reseed')}</span>
              </Button>
              <Button size="sm" type="submit" loading={busy}>
                {t('common.save')}
              </Button>
            </div>
          </Form>
        </Card>
      )}

      {/* Sectors */}
      {tab === 'sectors' && (
        <div className="crm-grid-2">
          <Card className="crm-panel">
            <CardTitle>{t('settings.tabs.sectors')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.sectors.map((s) => (
                <div key={s.id} className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] flex items-center justify-between">
                  <div>
                    <span className="font-medium text-[var(--foreground)]">{s.nameAr}</span>
                    <span className="text-[var(--muted-foreground)]"> · {s.nameEn}</span>
                  </div>
                  <span className="font-mono-tech text-[var(--muted-foreground)]">{s.code}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="crm-panel">
            <CardTitle>{t('common.add')}</CardTitle>
            <Form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setBusy(true);
                try {
                  await createSector(user.uid, {
                    code: secCode.toLowerCase(),
                    nameAr: secAr,
                    nameEn: secEn,
                    sortOrder: refs.sectors.length + 1,
                  });
                  setSecCode('');
                  setSecAr('');
                  setSecEn('');
                  await onRefsChanged();
                  showToast(locale === 'ar' ? 'تمت إضافة القطاع' : 'Sector created');
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-[var(--space-3)]"
            >
              <FormField label="Code (a-z)" required>
                <Input dir="ltr" value={secCode} onChange={(e) => setSecCode(e.target.value)} required />
              </FormField>
              <FormField label={t('companies.nameAr')} required>
                <Input value={secAr} onChange={(e) => setSecAr(e.target.value)} required />
              </FormField>
              <FormField label={t('companies.nameEn')} required>
                <Input dir="ltr" value={secEn} onChange={(e) => setSecEn(e.target.value)} required />
              </FormField>
              <Button size="sm" type="submit" loading={busy}>
                <Plus className="w-4 h-4" />
                <span>{t('common.add')}</span>
              </Button>
            </Form>
          </Card>
        </div>
      )}

      {/* Countries & Regions */}
      {tab === 'locations' && (
        <div className="crm-grid-2">
          <Card className="crm-panel">
            <CardTitle>{t('companies.country')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.countries.map((c) => (
                <div key={c.id} className="py-[var(--space-2)] flex items-center justify-between">
                  <span>
                    {c.nameAr} · {c.nameEn}
                  </span>
                  <span className="font-mono-tech text-[var(--muted-foreground)]">
                    {c.callingCode} · {c.currency}
                  </span>
                </div>
              ))}
            </div>

            <Form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setBusy(true);
                try {
                  await createCountry(user.uid, {
                    code: ctrCode,
                    nameAr: ctrAr,
                    nameEn: ctrEn,
                    currency: ctrCurrency,
                    callingCode: ctrCalling,
                    timezone: ctrTz,
                  });
                  setCtrCode('');
                  setCtrAr('');
                  setCtrEn('');
                  await onRefsChanged();
                  showToast(locale === 'ar' ? 'تمت إضافة الدولة' : 'Country added');
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-[var(--space-3)] pt-[var(--space-3)] border-t border-[var(--border)]"
            >
              <div className="crm-grid-2">
                <FormField label="ISO (EG, AE)" required>
                  <Input dir="ltr" value={ctrCode} onChange={(e) => setCtrCode(e.target.value)} required />
                </FormField>
                <FormField label="Calling Code" required>
                  <Input dir="ltr" value={ctrCalling} onChange={(e) => setCtrCalling(e.target.value)} required />
                </FormField>
              </div>
              <div className="crm-grid-2">
                <FormField label={t('companies.nameAr')} required>
                  <Input value={ctrAr} onChange={(e) => setCtrAr(e.target.value)} required />
                </FormField>
                <FormField label={t('companies.nameEn')} required>
                  <Input dir="ltr" value={ctrEn} onChange={(e) => setCtrEn(e.target.value)} required />
                </FormField>
              </div>
              <div className="crm-grid-2">
                <FormField label="Currency" required>
                  <Input dir="ltr" value={ctrCurrency} onChange={(e) => setCtrCurrency(e.target.value)} required />
                </FormField>
                <FormField label="Timezone" required>
                  <Input dir="ltr" value={ctrTz} onChange={(e) => setCtrTz(e.target.value)} required />
                </FormField>
              </div>
              <Button size="sm" type="submit" loading={busy}>
                <Plus className="w-4 h-4" />
                <span>{t('common.add')}</span>
              </Button>
            </Form>
          </Card>

          <Card className="crm-panel">
            <CardTitle>{t('companies.governorate')} / {t('companies.city')}</CardTitle>
            <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border)] text-xs">
              {refs.regions
                .filter((r) => !regCountryId || r.countryId === regCountryId)
                .map((r) => (
                  <div key={r.id} className="py-[var(--space-2)] flex items-center justify-between">
                    <span>
                      {r.nameAr} · {r.nameEn}
                    </span>
                    <span className="font-mono-tech text-[var(--muted-foreground)]">{r.level}</span>
                  </div>
                ))}
            </div>

            <Form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setBusy(true);
                try {
                  await createRegion(user.uid, {
                    countryId: regCountryId,
                    parentId: regLevel === 'governorate' ? null : regParentId || null,
                    level: regLevel,
                    nameAr: regAr,
                    nameEn: regEn,
                  });
                  setRegAr('');
                  setRegEn('');
                  await onRefsChanged();
                  showToast(locale === 'ar' ? 'تمت إضافة المنطقة' : 'Region added');
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-[var(--space-3)] pt-[var(--space-3)] border-t border-[var(--border)]"
            >
              <div className="crm-grid-2">
                <FormField label={t('companies.country')}>
                  <Select value={regCountryId} onChange={(e) => { setRegCountryId(e.target.value); setRegParentId(''); }}>
                    {refs.countries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {locale === 'ar' ? c.nameAr : c.nameEn}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Level">
                  <Select
                    value={regLevel}
                    onChange={(e) => { setRegLevel(e.target.value as RegionLevel); setRegParentId(''); }}
                  >
                    <option value="governorate">governorate</option>
                    <option value="city">city</option>
                    <option value="area">area</option>
                  </Select>
                </FormField>
              </div>
              {regLevel !== 'governorate' && (
                <FormField label={regLevel === 'area' ? t('companies.city') : t('companies.governorate')}>
                  <Select value={regParentId} onChange={(e) => setRegParentId(e.target.value)}>
                    <option value="">{t('common.none')}</option>
                    {refs.regions
                      .filter((r) => r.countryId === regCountryId && r.level === (regLevel === 'area' ? 'city' : 'governorate'))
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {locale === 'ar' ? g.nameAr : g.nameEn}
                        </option>
                      ))}
                  </Select>
                </FormField>
              )}
              <div className="crm-grid-2">
                <FormField label={t('companies.nameAr')} required>
                  <Input value={regAr} onChange={(e) => setRegAr(e.target.value)} required />
                </FormField>
                <FormField label={t('companies.nameEn')} required>
                  <Input dir="ltr" value={regEn} onChange={(e) => setRegEn(e.target.value)} required />
                </FormField>
              </div>
              <Button size="sm" type="submit" loading={busy}>
                <Plus className="w-4 h-4" />
                <span>{t('common.add')}</span>
              </Button>
            </Form>
          </Card>
        </div>
      )}

      {/* Pipeline Stages */}
      {tab === 'stages' && (
        <div className="crm-grid-2">
          <Card className="crm-panel">
            <FormField label={t('companies.sector')}>
              <Select value={stageSectorId} onChange={(e) => setStageSectorId(e.target.value)}>
                {refs.sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {locale === 'ar' ? s.nameAr : s.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.pipelineStages
                .filter((st) => st.sectorId === stageSectorId)
                .map((st) => (
                  <div key={st.id} className="py-[var(--space-2)] flex items-center justify-between">
                    <span>
                      <span className="font-mono-tech text-[var(--muted-foreground)] me-[var(--space-2)]">
                        #{st.position}
                      </span>
                      {st.nameAr} · {st.nameEn}
                    </span>
                    <span className="font-mono-tech text-[var(--accent-text)]">{st.outcomeType}</span>
                  </div>
                ))}
            </div>
          </Card>

          <Card className="crm-panel">
            <CardTitle>{t('common.add')}</CardTitle>
            <Form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setBusy(true);
                try {
                  await createPipelineStage(user.uid, {
                    sectorId: stageSectorId,
                    code: stgCode.toLowerCase(),
                    nameAr: stgAr,
                    nameEn: stgEn,
                    position: stgPos.trim() !== '' && Number.isFinite(Number(stgPos)) ? Number(stgPos) : 9,
                    outcomeType: stgOutcome,
                  });
                  setStgCode('');
                  setStgAr('');
                  setStgEn('');
                  await onRefsChanged();
                  showToast(locale === 'ar' ? 'تمت إضافة المرحلة' : 'Stage created');
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-[var(--space-3)]"
            >
              <div className="crm-grid-2">
                <FormField label="Code" required>
                  <Input dir="ltr" value={stgCode} onChange={(e) => setStgCode(e.target.value)} required />
                </FormField>
                <FormField label="Position" required>
                  <Input dir="ltr" type="number" value={stgPos} onChange={(e) => setStgPos(e.target.value)} required />
                </FormField>
              </div>
              <FormField label={t('companies.nameAr')} required>
                <Input value={stgAr} onChange={(e) => setStgAr(e.target.value)} required />
              </FormField>
              <FormField label={t('companies.nameEn')} required>
                <Input dir="ltr" value={stgEn} onChange={(e) => setStgEn(e.target.value)} required />
              </FormField>
              <FormField label="Outcome Type">
                <Select
                  value={stgOutcome}
                  onChange={(e) => setStgOutcome(e.target.value as StageOutcomeType)}
                >
                  <option value="open">open</option>
                  <option value="won">won</option>
                  <option value="lost">lost</option>
                  <option value="deferred">deferred</option>
                </Select>
              </FormField>
              <Button size="sm" type="submit" loading={busy}>
                <Plus className="w-4 h-4" />
                <span>{t('common.add')}</span>
              </Button>
            </Form>
          </Card>
        </div>
      )}

      {/* Sources & Tags */}
      {tab === 'sourcesTags' && (
        <div className="crm-grid-2">
          <Card className="crm-panel">
            <CardTitle>{t('companies.source')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.sources.map((s) => (
                <div key={s.id} className="py-[var(--space-2)] flex justify-between">
                  <span>{s.nameAr} · {s.nameEn}</span>
                  <span className="font-mono-tech text-[var(--muted-foreground)]">{s.code}</span>
                </div>
              ))}
            </div>
            <Form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setBusy(true);
                try {
                  await createSource(user.uid, { code: srcCode, nameAr: srcAr, nameEn: srcEn });
                  setSrcCode('');
                  setSrcAr('');
                  setSrcEn('');
                  await onRefsChanged();
                  showToast(locale === 'ar' ? 'تمت إضافة المصدر' : 'Source added');
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-[calc(var(--space-2)+var(--space-px)+var(--space-px))] pt-[var(--space-3)] border-t border-[var(--border)]"
            >
              <Input dir="ltr" aria-label="code" placeholder="code" value={srcCode} onChange={(e) => setSrcCode(e.target.value)} required />
              <Input aria-label={t('companies.nameAr')} placeholder={t('companies.nameAr')} value={srcAr} onChange={(e) => setSrcAr(e.target.value)} required />
              <Input dir="ltr" aria-label={t('companies.nameEn')} placeholder={t('companies.nameEn')} value={srcEn} onChange={(e) => setSrcEn(e.target.value)} required />
              <Button size="sm" type="submit" loading={busy}>{t('common.add')}</Button>
            </Form>
          </Card>

          <Card className="crm-panel">
            <CardTitle>{t('companies.tags')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.tags.map((tg) => (
                <div key={tg.id} className="py-[var(--space-2)] flex justify-between">
                  <span>{tg.nameAr} · {tg.nameEn}</span>
                </div>
              ))}
            </div>
            <Form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setBusy(true);
                try {
                  await createTag(user.uid, { nameAr: tagAr, nameEn: tagEn });
                  setTagAr('');
                  setTagEn('');
                  await onRefsChanged();
                  showToast(locale === 'ar' ? 'تمت إضافة الوسم' : 'Tag added');
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-[calc(var(--space-2)+var(--space-px)+var(--space-px))] pt-[var(--space-3)] border-t border-[var(--border)]"
            >
              <Input aria-label={t('companies.nameAr')} placeholder={t('companies.nameAr')} value={tagAr} onChange={(e) => setTagAr(e.target.value)} required />
              <Input dir="ltr" aria-label={t('companies.nameEn')} placeholder={t('companies.nameEn')} value={tagEn} onChange={(e) => setTagEn(e.target.value)} required />
              <Button size="sm" type="submit" loading={busy}>{t('common.add')}</Button>
            </Form>
          </Card>
        </div>
      )}

      {/* API Tokens */}
      {tab === 'tokens' && (
        <div className="crm-grid-2">
          <Card className="crm-panel">
            <div className="crm-row text-sm font-semibold" data-wrap="false">
              <KeyRound className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('settings.tabs.tokens')}</span>
            </div>

            {tokens.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[var(--border)] text-xs">
                {tokens.map((tk) => (
                  <div key={tk.id} className="py-[var(--space-3)] flex items-center justify-between gap-[var(--space-3)]">
                    <div className="space-y-[calc(var(--space-1)/2)] min-w-0">
                      <div className="font-medium text-[var(--foreground)]">{tk.label}</div>
                      <div className="font-mono-tech text-[var(--muted-foreground)]">
                        {tk.prefix}... · {tk.scopes.join(', ')} ·{' '}
                        {formatDateTime(new Date(tk.createdAt), locale, workspace.timezone)}
                      </div>
                    </div>
                    <div className="crm-row shrink-0" data-wrap="false">
                      <StatusText tone={tk.revokedAt ? 'error' : 'success'}>
                        {tk.revokedAt ? t('settings.revoked') : t('settings.active')}
                      </StatusText>
                      {!tk.revokedAt && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={async () => {
                            // Only say revoked once the server has said so. A network or server
                            // failure leaves the token active, and the row must keep saying that.
                            let revoked = false;
                            try {
                              await revokeApiToken(tk.id);
                              revoked = true;
                              showToast(locale === 'ar' ? 'تم إلغاء الرمز' : 'Token revoked');
                            } catch (err) {
                              if ((err as { status?: number }).status === 404) {
                                // Another tab revoked it first: the end state is revoked either way.
                                revoked = true;
                                showToast(locale === 'ar' ? 'الرمز ملغى بالفعل' : 'That token was already revoked');
                              } else {
                                showToast(formatAppError(err, locale), 'error');
                              }
                            }
                            if (!revoked) return;
                            setTokens((current) => current.map((token) =>
                              token.id === tk.id ? { ...token, revokedAt: token.revokedAt ?? new Date().toISOString() } : token,
                            ));
                            try {
                              setTokens((await listApiTokens()).tokens);
                            } catch (err) {
                              showToast(
                                `${locale === 'ar' ? 'تم الإلغاء، لكن القائمة لم تتحدث' : 'Revoked, but the list did not refresh'}: ${formatAppError(err, locale)}`,
                                'error',
                              );
                            }
                          }}
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>{t('settings.revokeToken')}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="crm-panel">
            <CardTitle>{t('settings.createToken')}</CardTitle>
            <Form onSubmit={(e) => void handleCreateToken(e)} className="crm-form-rows">
              <FormField label={t('settings.tokenLabel')} required>
                <Input
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                  placeholder="Assistant Automation Token"
                  required
                />
              </FormField>
              <FormField label={t('settings.tokenScopes')}>
                <div className="crm-row text-xs" data-space="relaxed">
                  {API_TOKEN_SCOPES.map((sc) => (
                    <label key={sc} className="inline-flex items-center gap-[var(--space-2)] cursor-pointer">
                      <Checkbox
                        checked={tokenScopes.includes(sc)}
                        onCheckedChange={() => toggleScope(sc)}
                      />
                      <span className="font-mono-tech">{sc}</span>
                    </label>
                  ))}
                </div>
              </FormField>
              <Button size="sm" type="submit" loading={busy}>
                <Plus className="w-4 h-4" />
                <span>{t('settings.createToken')}</span>
              </Button>
            </Form>
          </Card>
        </div>
      )}

      <Dialog
        open={Boolean(createdPlaintextToken)}
        onClose={() => setCreatedPlaintextToken(null)}
        title={t('settings.createToken')}
        maxWidthClass="max-w-md"
      >
        <div className="crm-stack" data-space="relaxed">
          <p className="text-xs text-[var(--warning-text)]">{t('settings.tokenOnceWarning')}</p>
          <div className="crm-inset">
            <code className="flex-1 text-xs font-mono-tech break-all" dir="ltr">
              {createdPlaintextToken}
            </code>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                if (!createdPlaintextToken) return;
                try {
                  await navigator.clipboard.writeText(createdPlaintextToken);
                  showToast(t('common.copied'));
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                }
              }}
            >
              <Copy className="w-3.5 h-3.5" />
            </Button>
          </div>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setCreatedPlaintextToken(null)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
