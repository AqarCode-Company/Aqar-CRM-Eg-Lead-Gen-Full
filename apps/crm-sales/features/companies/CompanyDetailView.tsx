import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  Mail,
  MessageSquare,
  Paperclip,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
/**
 * The record's quick actions are links (a tel: call, a WhatsApp thread, a demo site), so they
 * cannot be a Button. They share this one class string instead of each writing its own, which
 * is how they ended up at three different paddings.
 */
const QUICK_ACTION_CLASS =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-3 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]';

import { CompanyTimeline } from './CompanyTimeline';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { PageHeaderBadge } from '@aqar/ui/page-header-badge';
import { WebsiteBuilderField } from './WebsiteBuilderField';
import { useAuth } from '@aqar/auth';
import { TabNav } from '@aqar/ui/tab-nav';
import { websiteStatusLabel } from '../crm/companyLabels';
import { bareDomain } from '@aqar/shared-utils';
import { Form } from '@aqar/ui/form';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Switch } from '@aqar/ui/choice';
import { stageLabel } from '../crm/stageLabels';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatDateOnly, formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { resolveCompanyLocation } from '../crm/location';
import { buildTelUrl, buildWhatsAppUrl } from '../crm/phone';
import {
  CompanyDetailBundle,
  createActivity,
  createAttachmentMetadata,
  createContact,
  createOpportunity,
  deleteAttachmentMetadata,
  fetchCompanyDetailBundle,
  restoreCompany,
  softDeleteCompany,
  softDeleteContact,
  transitionOpportunityStage,
  setCompanyDemo,
  updateCompanyDemoUrl,
} from '../crm/crmService';
import type { Activity, Opportunity, PipelineStage, ReferenceDataBundle } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import {
  Button,
  Card,
  Checkbox,
  ConfirmationDialog,
  DatePicker,
  Dialog,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '@aqar/ui/primitives';
import { CompanyFormDialog } from './CompanyFormDialog';
import { EmailComposerDialog } from './EmailComposerDialog';

type DetailTab = 'overview' | 'contacts' | 'opportunities' | 'timeline' | 'attachments' | 'history';

interface CompanyDetailViewProps {
  companyId: string;
  refs: ReferenceDataBundle;
  timezone: string;
  refreshTick: number;
  onBack: () => void;
  onDataChanged: () => void;
}

export function CompanyDetailView({
  companyId,
  refs,
  timezone,
  refreshTick,
  onBack,
  onDataChanged,
}: CompanyDetailViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [bundle, setBundle] = useState<CompanyDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>('overview');

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [oppOpen, setOppOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [attOpen, setAttOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailRecipient, setEmailRecipient] = useState<string | null>(null);

  // Stage transition prompt when lost / deferred
  const [stagePrompt, setStagePrompt] = useState<{
    opp: Opportunity;
    targetStage: PipelineStage;
  } | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [deferredUntil, setDeferredUntil] = useState('');

  // Contact form
  const [cName, setCName] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cWhatsapp, setCWhatsapp] = useState(true);
  const [cLang, setCLang] = useState<'ar' | 'en'>('ar');
  const [cPrimary, setCPrimary] = useState(false);

  // Opportunity form
  const [oTitle, setOTitle] = useState('');
  const [oValue, setOValue] = useState('');
  const [oStageCode, setOStageCode] = useState('new');

  // Activity form
  const [aType, setAType] = useState<Activity['type']>('call');
  const [aSummary, setASummary] = useState('');
  const [aOutcome, setAOutcome] = useState('');
  const [aNextStep, setANextStep] = useState('');
  const [aDueAt, setADueAt] = useState('');

  // Attachment form
  const [attFileName, setAttFileName] = useState('');
  const [attUrl, setAttUrl] = useState('');
  const [attNotes, setAttNotes] = useState('');

  const [demoUrlDraft, setDemoUrlDraft] = useState('');
  const [savingDemo, setSavingDemo] = useState(false);
  const [demoCopied, setDemoCopied] = useState(false);

  const [busy, setBusy] = useState(false);
  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setBundle(null);
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCompanyDetailBundle(user.uid, companyId, signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setBundle(res);
      setDemoUrlDraft(res?.company.demoUrl ?? '');
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) setError(formatAppError(err, locale));
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => {
      requestAbort.abort();
      requestGuard.invalidate();
    };
  }, [user?.uid, companyId, refreshTick]);

  // A link to a company that is not there lands on the list rather than on an empty
  // detail screen, so a stale or mistyped id never leaves the user looking at nothing.
  useEffect(() => {
    if (!loading && !error && !bundle) onBack();
  }, [loading, error, bundle, onBack]);

  if (loading) return <LoadingState rows={8} />;
  if (error || !bundle) {
    return (
      <div className="crm-stack" data-space="relaxed">
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
        <ErrorState
          message={error || t('common.noData')}
          onRetry={() => void load()}
          retryLabel={t('common.retry')}
        />
      </div>
    );
  }

  const { company, contacts, opportunities, activities, attachments, auditLogs } = bundle;
  const sector = refs.sectors.find((s) => s.id === company.sectorId);
  const country = refs.countries.find((c) => c.id === company.countryId);
  const resolvedLoc = resolveCompanyLocation(company, refs, locale);
  const source = refs.sources.find((s) => s.id === company.sourceId);
  const sectorStages = refs.pipelineStages.filter((s) => s.sectorId === company.sectorId);
  const currentStage = sectorStages.find((s) => s.code === company.currentStageCode);
  const companyTags = refs.tags.filter((tg) => company.tagIds.includes(tg.id));

  const primaryPhone = company.phoneE164 || company.phone || contacts[0]?.phoneE164 || contacts[0]?.phone;
  const telUrl = buildTelUrl(company.phoneE164 || contacts[0]?.phoneE164, primaryPhone);
  const waUrl = buildWhatsAppUrl(company.phoneE164 || contacts[0]?.phoneE164);

  const normalizeHttpUrl = (raw: string) =>
    raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;

  const openEmailComposer = (recipient?: string | null) => {
    setEmailRecipient(recipient ?? company.email ?? contacts.find((c) => c.email)?.email ?? null);
    setEmailOpen(true);
  };

  const handleSaveDemoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingDemo(true);
    try {
      await updateCompanyDemoUrl(
        user.uid,
        user.email || user.uid,
        company.id,
        demoUrlDraft.trim() || null,
        company.demoUrl ?? null,
      );
      showToast(t('companies.demoSaved'));
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setSavingDemo(false);
    }
  };

  const handleToggleDemo = async (next: boolean) => {
    if (!user) return;
    setSavingDemo(true);
    try {
      await setCompanyDemo(user.uid, user.email || user.uid, company.id, next, Boolean(company.isDemo));
      showToast(next ? t('companies.demoMarked') : t('companies.demoUnmarked'));
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setSavingDemo(false);
    }
  };

  const handleCopyDemoUrl = async () => {
    if (!company.demoUrl) return;
    try {
      await navigator.clipboard.writeText(normalizeHttpUrl(company.demoUrl));
      setDemoCopied(true);
      showToast(t('common.copied'));
      setTimeout(() => setDemoCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };


  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await createContact(
        user.uid,
        user.email || user.uid,
        {
          companyId: company.id,
          fullName: cName,
          jobTitle: cTitle || null,
          phone: cPhone || null,
          email: cEmail || null,
          hasWhatsapp: cWhatsapp,
          preferredLanguage: cLang,
          isPrimary: cPrimary,
        },
        country?.callingCode ?? '+20',
      );
      setCName('');
      setCTitle('');
      setCPhone('');
      setCEmail('');
      setContactOpen(false);
      showToast(locale === 'ar' ? 'تمت إضافة جهة الاتصال' : 'Contact added');
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    const stageObj = sectorStages.find((s) => s.code === oStageCode) ?? sectorStages[0];
    try {
      await createOpportunity(user.uid, user.email || user.uid, {
        companyId: company.id,
        companyName: company.nameAr || company.nameEn || 'Company',
        sectorId: company.sectorId,
        title: oTitle,
        stageCode: stageObj?.code ?? 'new',
        stageId: stageObj?.id ?? null,
        estimatedValue: oValue ? Number(oValue) : null,
        currency: country?.currency ?? 'EGP',
        probability: 20,
        status: stageObj?.outcomeType ?? 'open',
      });
      setOTitle('');
      setOValue('');
      setOppOpen(false);
      showToast(locale === 'ar' ? 'تمت إضافة الفرصة التجارية' : 'Opportunity created');
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStageSelect = async (opp: Opportunity, nextCode: string) => {
    if (!user) return;
    const target = sectorStages.find((s) => s.code === nextCode);
    if (!target) return;
    if (target.outcomeType === 'lost' || target.outcomeType === 'deferred') {
      setStagePrompt({ opp, targetStage: target });
      setLostReason('');
      setDeferredUntil('');
      return;
    }
    try {
      await transitionOpportunityStage(user.uid, user.email || user.uid, opp, target);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة' : 'Stage updated');
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    }
  };

  const handleConfirmStagePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !stagePrompt) return;
    setBusy(true);
    try {
      await transitionOpportunityStage(
        user.uid,
        user.email || user.uid,
        stagePrompt.opp,
        stagePrompt.targetStage,
        {
          lostReason: lostReason || null,
          deferredUntil: deferredUntil ? new Date(`${deferredUntil}T09:00:00`) : null,
        },
      );
      setStagePrompt(null);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة' : 'Stage updated');
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await createActivity(user.uid, user.email || user.uid, {
        companyId: company.id,
        companyName: company.nameAr || company.nameEn || 'Company',
        type: aType,
        summary: aSummary,
        outcome: aOutcome || null,
        nextStep: aNextStep || null,
        occurredAt: new Date(),
        dueAt: aDueAt ? new Date(`${aDueAt}T10:00:00`) : null,
        isCompleted: !aDueAt,
      });
      setASummary('');
      setAOutcome('');
      setANextStep('');
      setADueAt('');
      setActOpen(false);
      showToast(locale === 'ar' ? 'تم تسجيل النشاط' : 'Activity logged');
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await createAttachmentMetadata(user.uid, user.email || user.uid, {
        companyId: company.id,
        fileName: attFileName,
        mimeType: 'application/octet-stream',
        sizeBytes: 0,
        externalUrl: attUrl || null,
        notes: attNotes || null,
      });
      setAttFileName('');
      setAttUrl('');
      setAttNotes('');
      setAttOpen(false);
      showToast(locale === 'ar' ? 'تمت إضافة المرفق' : 'Attachment added');
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-page-stack">
      <PageHeader
        back={{ label: t('companies.title'), onClick: onBack }}
        title={company.nameAr || company.nameEn}
        badge={
          company.isDeleted && (
            <PageHeaderBadge tone="danger">
              {locale === 'ar' ? 'مؤرشفة' : 'Archived'}
            </PageHeaderBadge>
          )
        }
        actions={
          <PageHeaderActions>
            {telUrl && (
              <a href={telUrl} className={QUICK_ACTION_CLASS}>
                <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('companies.quickCall')}</span>
              </a>
            )}
            {waUrl && (
              <a href={waUrl} target="_blank" rel="noopener noreferrer" className={QUICK_ACTION_CLASS}>
                <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('companies.quickWhatsApp')}</span>
              </a>
            )}
            <Button variant="secondary" size="sm" onClick={() => openEmailComposer(company.email)}>
              <Mail className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{t('companies.quickEmail')}</span>
            </Button>
            {company.demoUrl && (
              <a
                href={normalizeHttpUrl(company.demoUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className={QUICK_ACTION_CLASS}
              >
                <Globe className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('companies.openDemo')}</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            )}
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t('common.edit')}</span>
            </Button>
            {company.isDeleted ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  if (!user) return;
                  await restoreCompany(user.uid, user.email || user.uid, company.id);
                  onDataChanged();
                  
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('common.restore')}</span>
              </Button>
            ) : (
              <Button variant="danger" size="sm" aria-label={t('common.delete')} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </PageHeaderActions>
        }
      >
        <div className="flex flex-wrap items-center gap-[var(--space-2)] text-xs text-[var(--muted-foreground)]">
          {/* Only what the record holds: a missing sector leaves no placeholder and no stray separator. */}
          {sector && <span>{locale === 'ar' ? sector.nameAr : sector.nameEn}</span>}
          {sector && resolvedLoc.fullLabel && <span>·</span>}
          {resolvedLoc.fullLabel && <span>{resolvedLoc.fullLabel}</span>}
          <span>·</span>
          <span className="text-[var(--accent-text)] font-medium">
            {stageLabel(company.currentStageCode ?? 'new', sectorStages, locale)}
          </span>
        </div>
      </PageHeader>

      {/* Tabs: the reference's tray-and-pill tab primitive, not an underline strip */}
      <TabNav
        ariaLabel={t('companies.tabs.overview')}
        activeTab={tab}
        onChange={(id) => setTab(id as DetailTab)}
        tabs={[
          { id: 'overview', label: t('companies.tabs.overview') },
          { id: 'contacts', label: t('companies.tabs.contacts'), badge: contacts.length },
          { id: 'opportunities', label: t('companies.tabs.opportunities'), badge: opportunities.length },
          { id: 'timeline', label: t('companies.tabs.timeline'), badge: activities.length },
          { id: 'attachments', label: t('companies.tabs.attachments'), badge: attachments.length },
          { id: 'history', label: t('companies.tabs.history'), badge: auditLogs.length },
        ]}
      />

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="crm-grid-3">
          <div className="lg:col-span-3">
            <WebsiteBuilderField companyId={company.id} onChanged={onDataChanged} />
          </div>
          <Card className="lg:col-span-2 p-[var(--space-4)] text-sm crm-grid-2">
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.nameAr')}</div>
              <div className="font-medium">{company.nameAr || '—'}</div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.nameEn')}</div>
              <div className="font-medium" dir="ltr">{company.nameEn || '—'}</div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.phoneE164')}</div>
              <div className="font-mono-tech tabular-nums" dir="ltr">
                {company.phoneE164 || company.phone || '—'}
              </div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.email')}</div>
              <div className="font-mono-tech" dir="ltr">
                {company.email ? (
                  <button
                    type="button"
                    onClick={() => openEmailComposer(company.email)}
                    className="inline-flex items-center gap-[var(--space-2)] text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    <span>{company.email}</span>
                    <Mail className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span>—</span>
                )}
              </div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.website')}</div>
              <div className="crm-row" data-wrap="false">
                {company.website ? (
                  <a
                    href={normalizeHttpUrl(company.website)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--accent-text)] hover:underline truncate"
                    dir="ltr"
                  >
                    <span dir="ltr">{bareDomain(company.website)}</span>
                  </a>
                ) : (
                  <span>—</span>
                )}
              </div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.websiteStatus')}</div>
              <div>{websiteStatusLabel(company.websiteStatus, t, locale)}</div>
            </div>
            <div className="sm:col-span-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-muted)]/40 p-[var(--space-4)] space-y-[var(--space-3)]">
              <div className="crm-row" data-justify="between">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">
                  {t('companies.demoUrl')}
                </span>
                {company.demoUrl && (
                  <div className="crm-row" data-wrap="false" data-space="loose">
                    <a
                      href={normalizeHttpUrl(company.demoUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-[var(--space-1)] text-xs font-medium text-[var(--accent-text)] hover:underline"
                    >
                      <span>{t('companies.openDemo')}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyDemoUrl()}
                      className="inline-flex items-center gap-[var(--space-1)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                    >
                      {demoCopied ? (
                        <Check className="w-3.5 h-3.5 text-[var(--success-text)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{demoCopied ? t('common.copied') : t('common.copy')}</span>
                    </button>
                  </div>
                )}
              </div>
              <Form onSubmit={(e) => void handleSaveDemoUrl(e)} className="flex flex-col sm:flex-row gap-[var(--space-2)]">
                <Input
                  dir="ltr"
                  value={demoUrlDraft}
                  onChange={(e) => setDemoUrlDraft(e.target.value)}
                  placeholder={t('companies.demoUrlPlaceholder')}
                  className="flex-1"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  loading={savingDemo}
                  className="shrink-0"
                >
                  {t('companies.saveDemoUrl')}
                </Button>
              </Form>
            </div>
            {/* A demo project must never be counted as a real prospect, so the flag is a control here and
                the prospects list reads it, rather than a note someone has to remember to add. */}
            <div className="sm:col-span-2">
              <Switch
                checked={Boolean(company.isDemo)}
                onChange={(event) => void handleToggleDemo(event.target.checked)}
                disabled={savingDemo}
                label={t('companies.demoProject')}
                hint={t('companies.demoProjectHint')}
              />
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.propertyType')}</div>
              <div>{company.propertyType || '—'}</div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.roomCount')}</div>
              <div className="font-mono-tech tabular-nums">{formatNumber(company.roomCount)}</div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.source')}</div>
              <div>
                {source ? (locale === 'ar' ? source.nameAr : source.nameEn) : '—'}
              </div>
            </div>
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.lastContact')}</div>
              <div className="font-mono-tech tabular-nums">
                {formatDateTime(company.lastContactAt, locale, timezone)}
              </div>
            </div>
            <div className="crm-stack sm:col-span-2" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.address')}</div>
              <div>{company.address || '—'}</div>
            </div>
            <div className="crm-stack sm:col-span-2" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('common.notes')}</div>
              <div className=" whitespace-pre-wrap text-[var(--muted-foreground)]">
                {company.notes || '—'}
              </div>
            </div>
          </Card>

          <Card className="crm-panel">
            <div className="crm-stack" data-space="tight">
              <div className="text-xs text-[var(--muted-foreground)]">{t('companies.nextAction')}</div>
              <div className="text-sm font-medium">{company.nextAction || '—'}</div>
              {company.nextActionDueAt && (
                <div className="mt-[var(--space-1)] text-xs font-mono-tech text-[var(--warning-text)]">
                  {formatDateOnly(company.nextActionDueAt, locale, timezone)}
                </div>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-[var(--space-4)]">
              <div className="text-xs text-[var(--muted-foreground)] mb-[var(--space-2)]">{t('companies.tags')}</div>
              {companyTags.length === 0 ? (
                <div className="text-xs text-[var(--muted-foreground)]">—</div>
              ) : (
                <div className="text-xs text-[var(--foreground)]">
                  {companyTags.map((tg) => (locale === 'ar' ? tg.nameAr : tg.nameEn)).join(' · ')}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === 'contacts' && (
        <div className="crm-stack" data-space="loose">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setContactOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>{t('contacts.addContact')}</span>
            </Button>
          </div>
          {contacts.length === 0 ? (
            <Card className="p-[var(--space-6)] text-center text-xs text-[var(--muted-foreground)]">
              {t('common.noData')}
            </Card>
          ) : (
            <div className="crm-grid-2">
              {contacts.map((ct) => {
                const cTel = buildTelUrl(ct.phoneE164, ct.phone);
                const cWa = ct.hasWhatsapp ? buildWhatsAppUrl(ct.phoneE164) : null;
                return (
                  <Card key={ct.id} className="p-[var(--space-4)] flex items-start justify-between gap-[var(--space-3)]">
                    <div className="crm-stack" data-space="tight">
                      <div className="text-sm font-semibold text-[var(--foreground)]">
                        {ct.fullName}{' '}
                        {ct.isPrimary && (
                          <span className="text-xs font-normal text-[var(--accent-text)]">
                            · {t('contacts.isPrimary')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--muted-foreground)]">
                        {ct.jobTitle || '—'}
                      </div>
                      <div className="text-xs font-mono-tech tabular-nums" dir="ltr">
                        {ct.phoneE164 || ct.phone || '—'} {ct.email ? `· ${ct.email}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-[var(--space-2)] shrink-0">
                      {cTel && (
                        <a
                          href={cTel}
                          className="crm-tile"
                          title={t('contacts.callNow')}
                        >
                          <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        </a>
                      )}
                      {cWa && (
                        <a
                          href={cWa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="crm-tile"
                          title={t('contacts.whatsappOpen')}
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        </a>
                      )}
                      {ct.email && (
                        <button
                          type="button"
                          onClick={() => openEmailComposer(ct.email)}
                          className="crm-tile cursor-pointer"
                          title={t('companies.quickEmail')}
                        >
                          <Mail className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await softDeleteContact(user.uid, user.email || user.uid, ct);
                          await load();
                        }}
                        className="crm-tile crm-tile-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'opportunities' && (
        <div className="crm-stack" data-space="loose">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setOppOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>{t('opportunities.addOpportunity')}</span>
            </Button>
          </div>
          {opportunities.length === 0 ? (
            <Card className="p-[var(--space-6)] text-center text-xs text-[var(--muted-foreground)]">
              {t('common.noData')}
            </Card>
          ) : (
            <div className="space-y-[var(--space-3)]">
              {opportunities.map((opp) => (
                <Card key={opp.id} className="p-[var(--space-4)] flex flex-wrap items-center justify-between gap-[var(--space-4)]">
                  <div className="crm-stack" data-space="tight">
                    <div className="text-sm font-semibold text-[var(--foreground)]">
                      {opp.title}
                    </div>
                    <div className="text-xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-[var(--space-2)]">
                      <span>{t(`opportunities.statuses.${opp.status}`)}</span>
                      {opp.estimatedValue !== null && (
                        <>
                          <span>·</span>
                          <span className="font-mono-tech tabular-nums">
                            {formatNumber(opp.estimatedValue)} {opp.currency || 'EGP'}
                          </span>
                        </>
                      )}
                      {opp.lostReason && (
                        <>
                          <span>·</span>
                          <span className="text-[var(--error-text)]">{opp.lostReason}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <Select
                    className="w-48"
                    value={opp.stageCode}
                    onChange={(e) => void handleStageSelect(opp, e.target.value)}
                  >
                    {sectorStages.map((st) => (
                      <option key={st.id} value={st.code}>
                        {locale === 'ar' ? st.nameAr : st.nameEn}
                      </option>
                    ))}
                  </Select>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="crm-stack" data-space="loose">
          <CompanyTimeline companyId={company.id} />
          {/* One way in: the card above writes every new interaction. What the old activity
              records hold is still here to read, and it is named for what it is. */}
          <div className="pt-[var(--space-2)]">
            <h3 className="text-sm font-semibold">{t('companies.legacyActivities')}</h3>
            <p className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">{t('companies.legacyActivitiesHint')}</p>
          </div>
          {activities.length === 0 ? (
            <Card className="p-[var(--space-6)] text-center text-xs text-[var(--muted-foreground)]">
              {t('common.noData')}
            </Card>
          ) : (
            <Card className="divide-y divide-[var(--border)]">
              {activities.map((act) => (
                <div key={act.id} className="p-[var(--space-4)] space-y-[var(--space-1)]">
                  <div className="crm-row" data-wrap="false" data-justify="between">
                    <span className="text-xs font-semibold text-[var(--accent-text)]">
                      {t(`activities.types.${act.type}`)}
                    </span>
                    <span className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                      {formatDateTime(act.occurredAt, locale, timezone)}
                    </span>
                  </div>
                  <div className="text-sm text-[var(--foreground)]">{act.summary}</div>
                  {act.outcome && (
                    <div className="text-xs text-[var(--muted-foreground)]">
                      {t('activities.outcome')}: {act.outcome}
                    </div>
                  )}
                  {act.nextStep && (
                    <div className="text-xs text-[var(--warning-text)]">
                      {t('activities.nextStep')}: {act.nextStep}
                    </div>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {tab === 'attachments' && (
        <div className="crm-stack" data-space="loose">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setAttOpen(true)}>
              <Paperclip className="w-4 h-4" />
              <span>{t('companies.addAttachment')}</span>
            </Button>
          </div>
          {attachments.length === 0 ? (
            <Card className="p-[var(--space-6)] text-center text-xs text-[var(--muted-foreground)]">
              {t('common.noData')}
            </Card>
          ) : (
            <Card className="divide-y divide-[var(--border)]">
              {attachments.map((att) => (
                <div key={att.id} className="p-[var(--space-4)] flex items-center justify-between gap-[var(--space-3)]">
                  <div>
                    <div className="text-sm font-medium text-[var(--foreground)]">{att.fileName}</div>
                    {att.notes && (
                      <div className="text-xs text-[var(--muted-foreground)]">{att.notes}</div>
                    )}
                  </div>
                  <div className="crm-row" data-wrap="false">
                    {att.externalUrl && (
                      <a
                        href={att.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="crm-tile"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await deleteAttachmentMetadata(user.uid, att.id);
                        await load();
                      }}
                      className="crm-tile crm-tile-danger cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {tab === 'history' && (
        <Card className="divide-y divide-[var(--border)]">
          {auditLogs.length === 0 ? (
            <div className="p-[var(--space-6)] text-center text-xs text-[var(--muted-foreground)]">
              {t('common.noData')}
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-[var(--space-4)] space-y-[var(--space-1)] text-xs">
                <div className="crm-row" data-wrap="false" data-justify="between">
                  <span className="font-semibold text-[var(--foreground)]">
                    {log.action} · {log.entity}
                  </span>
                  <span className="font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {formatDateTime(log.createdAt, locale, timezone)}
                  </span>
                </div>
                <div className="text-[var(--muted-foreground)]">
                  {log.actorLabel} · {log.changedFields.join(', ')}
                </div>
              </div>
            ))
          )}
        </Card>
      )}

      {/* Modals */}
      <CompanyFormDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        refs={refs}
        editingCompany={company}
        onSaved={() => {
          onDataChanged();
          
        }}
      />

      <ConfirmationDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          if (!user) return;
          setBusy(true);
          try {
            await softDeleteCompany(
              user.uid,
              user.email || user.uid,
              company.id,
              company.nameAr || company.nameEn || company.id,
            );
            setDeleteOpen(false);
            onDataChanged();
            onBack();
          } finally {
            setBusy(false);
          }
        }}
        title={t('companies.confirmDeleteTitle')}
        description={t('companies.confirmDeleteDesc')}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        loading={busy}
      />

      {/* Add Contact Modal */}
      <Dialog
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title={t('contacts.addContact')}
        maxWidthClass="max-w-md"
      >
        <Form onSubmit={(e) => void handleAddContact(e)} className="space-y-[var(--space-3)]">
          <FormField label={t('contacts.fullName')} required>
            <Input value={cName} onChange={(e) => setCName(e.target.value)} required />
          </FormField>
          <FormField label={t('contacts.jobTitle')}>
            <Input value={cTitle} onChange={(e) => setCTitle(e.target.value)} />
          </FormField>
          <FormField label={t('companies.phone')}>
            <Input dir="ltr" value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
          </FormField>
          <FormField label={t('companies.email')}>
            <Input dir="ltr" type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} />
          </FormField>
          <FormField label={t('contacts.preferredLanguage')}>
            <Select value={cLang} onChange={(e) => setCLang(e.target.value as 'ar' | 'en')}>
              <option value="ar">{t('common.arabic')}</option>
              <option value="en">{t('common.english')}</option>
            </Select>
          </FormField>
          <div className="crm-row pt-[var(--space-1)] text-xs" data-wrap="false" data-space="relaxed">
            <label className="crm-row cursor-pointer" data-wrap="false">
              <Checkbox
                checked={cWhatsapp}
                onCheckedChange={setCWhatsapp}
              />
              <span>{t('contacts.hasWhatsapp')}</span>
            </label>
            <label className="crm-row cursor-pointer" data-wrap="false">
              <Checkbox
                checked={cPrimary}
                onCheckedChange={setCPrimary}
              />
              <span>{t('contacts.isPrimary')}</span>
            </label>
          </div>
          <div className="crm-row pt-[var(--space-3)] border-t border-[var(--border)]" data-wrap="false" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setContactOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.save')}
            </Button>
          </div>
        </Form>
      </Dialog>

      {/* Add Opportunity Modal */}
      <Dialog
        open={oppOpen}
        onClose={() => setOppOpen(false)}
        title={t('opportunities.addOpportunity')}
        maxWidthClass="max-w-md"
      >
        <Form onSubmit={(e) => void handleAddOpportunity(e)} className="space-y-[var(--space-3)]">
          <FormField label={t('opportunities.opportunityTitle')} required>
            <Input value={oTitle} onChange={(e) => setOTitle(e.target.value)} required />
          </FormField>
          <FormField label={t('opportunities.stage')}>
            <Select value={oStageCode} onChange={(e) => setOStageCode(e.target.value)}>
              {sectorStages
                .filter((st) => st.outcomeType === 'open')
                .map((st) => (
                  <option key={st.id} value={st.code}>
                    {locale === 'ar' ? st.nameAr : st.nameEn}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField label={t('opportunities.estimatedValue')}>
            <Input
              dir="ltr"
              type="number"
              min={0}
              value={oValue}
              onChange={(e) => setOValue(e.target.value)}
            />
          </FormField>
          <div className="crm-row pt-[var(--space-3)] border-t border-[var(--border)]" data-wrap="false" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setOppOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.save')}
            </Button>
          </div>
        </Form>
      </Dialog>

      {/* Stage Prompt for Lost / Deferred */}
      <Dialog
        open={Boolean(stagePrompt)}
        onClose={() => setStagePrompt(null)}
        title={
          stagePrompt
            ? locale === 'ar'
              ? stagePrompt.targetStage.nameAr
              : stagePrompt.targetStage.nameEn
            : ''
        }
        maxWidthClass="max-w-md"
      >
        <Form onSubmit={(e) => void handleConfirmStagePrompt(e)} className="space-y-[var(--space-4)]">
          {stagePrompt?.targetStage.outcomeType === 'lost' && (
            <FormField label={t('opportunities.lostReason')} required>
              <Textarea
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                required
              />
            </FormField>
          )}
          {stagePrompt?.targetStage.outcomeType === 'deferred' && (
            <FormField label={t('opportunities.deferredUntil')} required>
              <DatePicker
                value={deferredUntil}
                onChange={setDeferredUntil}
                required
              />
            </FormField>
          )}
          <div className="crm-row" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setStagePrompt(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.confirm')}
            </Button>
          </div>
        </Form>
      </Dialog>

      {/* Add Activity Modal */}
      <Dialog
        open={actOpen}
        onClose={() => setActOpen(false)}
        title={t('activities.addActivity')}
        maxWidthClass="max-w-md"
      >
        <Form onSubmit={(e) => void handleAddActivity(e)} className="space-y-[var(--space-3)]">
          <FormField label={t('activities.type')}>
            <Select value={aType} onChange={(e) => setAType(e.target.value as Activity['type'])}>
              {(['call', 'whatsapp', 'email', 'meeting', 'visit', 'note', 'task'] as Activity['type'][]).map(
                (tp) => (
                  <option key={tp} value={tp}>
                    {t(`activities.types.${tp}`)}
                  </option>
                ),
              )}
            </Select>
          </FormField>
          <FormField label={t('activities.summary')} required>
            <Textarea value={aSummary} onChange={(e) => setASummary(e.target.value)} required />
          </FormField>
          <FormField label={t('activities.outcome')}>
            <Input value={aOutcome} onChange={(e) => setAOutcome(e.target.value)} />
          </FormField>
          <FormField label={t('activities.nextStep')}>
            <Input value={aNextStep} onChange={(e) => setANextStep(e.target.value)} />
          </FormField>
          <FormField label={t('activities.dueAt')}>
            <DatePicker value={aDueAt} onChange={setADueAt} />
          </FormField>
          <div className="crm-row pt-[var(--space-3)] border-t border-[var(--border)]" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setActOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.save')}
            </Button>
          </div>
        </Form>
      </Dialog>

      {/* Add Attachment Modal */}
      <Dialog
        open={attOpen}
        onClose={() => setAttOpen(false)}
        title={t('companies.addAttachment')}
        maxWidthClass="max-w-md"
      >
        <Form onSubmit={(e) => void handleAddAttachment(e)} className="space-y-[var(--space-3)]">
          <FormField label={locale === 'ar' ? 'اسم الملف / الوصف' : 'File Label'} required>
            <Input value={attFileName} onChange={(e) => setAttFileName(e.target.value)} required />
          </FormField>
          <FormField label={locale === 'ar' ? 'الرابط الخارجي (Drive / PDF)' : 'External URL'}>
            <Input dir="ltr" type="url" value={attUrl} onChange={(e) => setAttUrl(e.target.value)} />
          </FormField>
          <FormField label={t('common.notes')}>
            <Input value={attNotes} onChange={(e) => setAttNotes(e.target.value)} />
          </FormField>
          <div className="crm-row pt-[var(--space-3)] border-t border-[var(--border)]" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setAttOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.save')}
            </Button>
          </div>
        </Form>
      </Dialog>

      <EmailComposerDialog
        open={emailOpen}
        onClose={() => setEmailOpen(false)}
        company={company}
        contacts={contacts}
        initialRecipientEmail={emailRecipient}
        onLogged={() => {
          onDataChanged();
          
        }}
      />
    </div>
  );
}
