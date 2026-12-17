import React, { useEffect, useState } from 'react';
import { CardTitle } from '../../components/ui/Primitives';
import { Copy, KeyRound, Plus, RefreshCw, ShieldOff } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { TabNav } from '../../components/ui/TabNav';
import { Form } from '../../components/ui/Form';
import { formatAppError } from '../../lib/errors';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { formatDateTime } from '../../lib/formatting';
import {
  createApiToken,
  createCountry,
  createPipelineStage,
  createRegion,
  createSector,
  createSource,
  createTag,
  listApiTokens,
  revokeApiToken,
  updateWorkspacePreferences,
} from '../../services/crmService';
import { ensureWorkspaceAndSeed } from '../../services/seedService';
import type {
  ApiScope,
  ApiToken,
  ReferenceDataBundle,
  RegionLevel,
  StageOutcomeType,
  Workspace,
} from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import {
  Button,
  Card,
  Checkbox,
  Dialog,
  FormField,
  Input,
  Select,
  StatusText,
} from '../../components/ui/Primitives';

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
  const [tokenScopes, setTokenScopes] = useState<ApiScope[]>(['read', 'write']);
  const [createdPlaintextToken, setCreatedPlaintextToken] = useState<string | null>(null);
  const [tokenRequestGuard] = useState(createRequestSequenceGuard);

  useEffect(() => {
    if (!user) {
      setTokens([]);
      return;
    }
    const requestId = tokenRequestGuard.begin();
    void listApiTokens(user.uid)
      .then((items) => {
        if (tokenRequestGuard.isCurrent(requestId)) setTokens(items);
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
      const res = await createApiToken(
        user.uid,
        user.email || user.uid,
        tokenLabel,
        tokenScopes,
      );
      setCreatedPlaintextToken(res.plaintextToken);
      setTokenLabel('');
      setTokens(await listApiTokens(user.uid));
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleScope = (scope: ApiScope) => {
    setTokenScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('settings.title')}</h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">{t('settings.subtitle')}</p>
      </div>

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
        <Card className="p-5 max-w-xl space-y-5">
          <Form onSubmit={(e) => void handleSavePrefs(e)} className="space-y-4">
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <CardTitle>{t('settings.tabs.sectors')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.sectors.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-medium text-[var(--foreground)]">{s.nameAr}</span>
                    <span className="text-[var(--muted-foreground)]"> · {s.nameEn}</span>
                  </div>
                  <span className="font-mono-tech text-[var(--muted-foreground)]">{s.code}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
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
              className="space-y-3"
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-4">
            <CardTitle>{t('companies.country')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.countries.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between">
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
              className="space-y-3 pt-3 border-t border-[var(--border)]"
            >
              <div className="grid grid-cols-2 gap-2">
                <FormField label="ISO (EG, AE)" required>
                  <Input dir="ltr" value={ctrCode} onChange={(e) => setCtrCode(e.target.value)} required />
                </FormField>
                <FormField label="Calling Code" required>
                  <Input dir="ltr" value={ctrCalling} onChange={(e) => setCtrCalling(e.target.value)} required />
                </FormField>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <FormField label={t('companies.nameAr')} required>
                  <Input value={ctrAr} onChange={(e) => setCtrAr(e.target.value)} required />
                </FormField>
                <FormField label={t('companies.nameEn')} required>
                  <Input dir="ltr" value={ctrEn} onChange={(e) => setCtrEn(e.target.value)} required />
                </FormField>
              </div>
              <div className="grid grid-cols-2 gap-2">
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

          <Card className="p-5 space-y-4">
            <CardTitle>{t('companies.governorate')} / {t('companies.city')}</CardTitle>
            <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border)] text-xs">
              {refs.regions
                .filter((r) => !regCountryId || r.countryId === regCountryId)
                .map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between">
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
                    parentId: regParentId || null,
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
              className="space-y-3 pt-3 border-t border-[var(--border)]"
            >
              <div className="grid grid-cols-2 gap-2">
                <FormField label={t('companies.country')}>
                  <Select value={regCountryId} onChange={(e) => setRegCountryId(e.target.value)}>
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
                    onChange={(e) => setRegLevel(e.target.value as RegionLevel)}
                  >
                    <option value="governorate">governorate</option>
                    <option value="city">city</option>
                    <option value="area">area</option>
                  </Select>
                </FormField>
              </div>
              {regLevel !== 'governorate' && (
                <FormField label={t('companies.governorate')}>
                  <Select value={regParentId} onChange={(e) => setRegParentId(e.target.value)}>
                    <option value="">{t('common.none')}</option>
                    {refs.regions
                      .filter((r) => r.countryId === regCountryId && r.level === 'governorate')
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {locale === 'ar' ? g.nameAr : g.nameEn}
                        </option>
                      ))}
                  </Select>
                </FormField>
              )}
              <div className="grid grid-cols-2 gap-2">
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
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
                  <div key={st.id} className="py-2 flex items-center justify-between">
                    <span>
                      <span className="font-mono-tech text-[var(--muted-foreground)] me-2">
                        #{st.position}
                      </span>
                      {st.nameAr} · {st.nameEn}
                    </span>
                    <span className="font-mono-tech text-[var(--accent)]">{st.outcomeType}</span>
                  </div>
                ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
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
                    position: Number(stgPos) || 9,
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
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-4">
            <CardTitle>{t('companies.source')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.sources.map((s) => (
                <div key={s.id} className="py-2 flex justify-between">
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
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-2.5 pt-3 border-t border-[var(--border)]"
            >
              <Input dir="ltr" aria-label="code" placeholder="code" value={srcCode} onChange={(e) => setSrcCode(e.target.value)} required />
              <Input aria-label={t('companies.nameAr')} placeholder={t('companies.nameAr')} value={srcAr} onChange={(e) => setSrcAr(e.target.value)} required />
              <Input dir="ltr" aria-label={t('companies.nameEn')} placeholder={t('companies.nameEn')} value={srcEn} onChange={(e) => setSrcEn(e.target.value)} required />
              <Button size="sm" type="submit" loading={busy}>{t('common.add')}</Button>
            </Form>
          </Card>

          <Card className="p-5 space-y-4">
            <CardTitle>{t('companies.tags')}</CardTitle>
            <div className="divide-y divide-[var(--border)] text-xs">
              {refs.tags.map((tg) => (
                <div key={tg.id} className="py-2 flex justify-between">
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
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-2.5 pt-3 border-t border-[var(--border)]"
            >
              <Input aria-label={t('companies.nameAr')} placeholder={t('companies.nameAr')} value={tagAr} onChange={(e) => setTagAr(e.target.value)} required />
              <Input dir="ltr" placeholder={t('companies.nameEn')} value={tagEn} onChange={(e) => setTagEn(e.target.value)} required />
              <Button size="sm" type="submit" loading={busy}>{t('common.add')}</Button>
            </Form>
          </Card>
        </div>
      )}

      {/* API Tokens */}
      {tab === 'tokens' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="w-4 h-4 text-[var(--accent)]" />
              <span>{t('settings.tabs.tokens')}</span>
            </div>

            {tokens.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[var(--border)] text-xs">
                {tokens.map((tk) => (
                  <div key={tk.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-medium text-[var(--foreground)]">{tk.label}</div>
                      <div className="font-mono-tech text-[var(--muted-foreground)]">
                        {tk.tokenPrefix}... · {tk.scopes.join(', ')} ·{' '}
                        {formatDateTime(tk.createdAt, locale, workspace.timezone)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusText tone={tk.revokedAt ? 'error' : 'success'}>
                        {tk.revokedAt ? t('settings.revoked') : t('settings.active')}
                      </StatusText>
                      {!tk.revokedAt && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={async () => {
                            if (!user) return;
                            await revokeApiToken(user.uid, user.email || user.uid, tk.id);
                            setTokens(await listApiTokens(user.uid));
                            showToast(locale === 'ar' ? 'تم إلغاء الرمز' : 'Token revoked');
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

          <Card className="p-5 space-y-4">
            <CardTitle>{t('settings.createToken')}</CardTitle>
            <Form onSubmit={(e) => void handleCreateToken(e)} className="space-y-4">
              <FormField label={t('settings.tokenLabel')} required>
                <Input
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                  placeholder="Assistant Automation Token"
                  required
                />
              </FormField>
              <FormField label={t('settings.tokenScopes')}>
                <div className="flex items-center gap-4 text-xs">
                  {(['read', 'write', 'admin'] as ApiScope[]).map((sc) => (
                    <label key={sc} className="inline-flex items-center gap-2 cursor-pointer">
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
        <div className="space-y-4">
          <p className="text-xs text-[var(--warning)]">{t('settings.tokenOnceWarning')}</p>
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-3">
            <code className="flex-1 text-xs font-mono-tech break-all" dir="ltr">
              {createdPlaintextToken}
            </code>
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('common.copy')}
              title={t('common.copy')}
              onClick={() => {
                if (createdPlaintextToken) {
                  void navigator.clipboard.writeText(createdPlaintextToken);
                  showToast(t('common.copied'));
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
