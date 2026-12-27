import React, { useEffect, useMemo, useState } from 'react';
import { Form } from '@aqar/ui/form';
import { ChevronDown, ExternalLink, FileText, Mail, Send } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { dateTimeInTimezoneToUtc } from '../activities/timezone';
import { createActivity } from '../crm/crmService';
import type { Company, Contact } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import {
  Button,
  Checkbox,
  DatePicker,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FormField,
  Input,
  Select,
  Textarea,
} from '@aqar/ui/primitives';

interface EmailComposerDialogProps {
  open: boolean;
  onClose: () => void;
  company: Company;
  contacts: Contact[];
  timezone: string;
  initialRecipientEmail?: string | null;
  onLogged: () => void;
}

interface EmailTemplate {
  id: string;
  labelAr: string;
  labelEn: string;
  subject: (companyName: string) => string;
  body: (companyName: string, locationText: string, demoUrl?: string | null) => string;
}

function formatDemoUrlForEmail(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  return trimmed.startsWith('http://') || trimmed.startsWith('https://')
    ? trimmed
    : `https://${trimmed}`;
}

const EMAIL_TEMPLATES: EmailTemplate[] = [
  {
    id: 'direct_booking_ar',
    labelAr: 'عرض موقع رسمي وحجز مباشر (عربي)',
    labelEn: 'Direct Booking Website Pitch (AR)',
    subject: (name) => `تطوير الموقع الرسمي ونظام الحجز المباشر لـ ${name}`,
    body: (name, loc, demoUrl) => {
      const demo = formatDemoUrlForEmail(demoUrl);
      return (
        `السلام عليكم فريق إدارة ${name}،\n\n` +
        `تحية طيبة وبعد،\n` +
        `نحن في AqarCode نساعد الفنادق والمنشآت السياحية${loc ? ` في ${loc}` : ''} على زيادة الحجوزات المباشرة وتقليل عمولات منصات الحجز (OTA) عبر موقع رسمي سريع ومتوافق مع الجوال ومحركات البحث، مرتبط مباشرة بالواتساب ونظام الحجز.\n\n` +
        (demo
          ? `قمنا بإعداد نموذج أولي (Demo) مخصص لكم للمعاينة المباشرة:\n${demo}\n\n`
          : '') +
        `يسعدنا مشاركة تصور مختصر ومراجعة تقنية سريعة لحسابكم في مكالمة مدتها 10 دقائق هذا الأسبوع.\n\n` +
        `مع خالص التحية،`
      );
    },
  },
  {
    id: 'audit_followup_ar',
    labelAr: 'متابعة بعد مكالمة أو مراجعة تقنية (عربي)',
    labelEn: 'Audit & Post-Call Follow-up (AR)',
    subject: (name) => `متابعة بخصوص التطوير الرقمي لـ ${name}`,
    body: (name, _loc, demoUrl) => {
      const demo = formatDemoUrlForEmail(demoUrl);
      return (
        `مرحبًا فريق ${name}،\n\n` +
        `سعدنا بالتواصل معكم اليوم. نرسل لكم ملخص النقاط الخاصة بتحسين الظهور على جوجل، تأمين شهادة الموقع (SSL)، وتفعيل الحجز المباشر للغرف عبر الموقع والواتساب.\n\n` +
        (demo
          ? `رابط المعاينة التجريبي (Demo) الخاص بـ ${name}:\n${demo}\n\n`
          : '') +
        `في انتظار تأكيدكم بالموعد المناسب لاستعراض النموذج الأولي والتكلفة التقديرية.\n\n` +
        `تحياتي،`
      );
    },
  },
  {
    id: 'direct_booking_en',
    labelAr: 'عرض موقع وحجز مباشر (إنجليزي)',
    labelEn: 'Direct Booking & Website Redesign (EN)',
    subject: (name) => `Direct Booking Website Proposal for ${name}`,
    body: (name, loc, demoUrl) => {
      const demo = formatDemoUrlForEmail(demoUrl);
      return (
        `Hello ${name} Team,\n\n` +
        `I hope you are doing well.\n` +
        `At AqarCode, we build fast, mobile-first hotel websites${loc ? ` in ${loc}` : ''} with integrated direct booking, WhatsApp inquiry routing, and local Google SEO to help reduce reliance on high-commission OTA channels.\n\n` +
        (demo
          ? `We prepared a live preview demo tailored for ${name}:\n${demo}\n\n`
          : '') +
        `Would you be open to a brief 10-minute walkthrough of how we can elevate ${name}'s online presence this month?\n\n` +
        `Best regards,`
      );
    },
  },
];

function triggerMailtoClient(mailtoUrl: string): void {
  const anchor = document.createElement('a');
  anchor.href = mailtoUrl;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function EmailComposerDialog({
  open,
  onClose,
  company,
  contacts,
  timezone,
  initialRecipientEmail,
  onLogged,
}: EmailComposerDialogProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const companyName = company.nameAr || company.nameEn || 'Company';
  const locationText = company.regionLabel || '';

  const knownRecipients = useMemo(() => {
    const items: Array<{ email: string; label: string }> = [];
    const seen = new Set<string>();

    if (company.email?.trim()) {
      const em = company.email.trim();
      seen.add(em.toLowerCase());
      items.push({
        email: em,
        label: `${companyName} (${locale === 'ar' ? 'البريد الرئيسي' : 'Company'})`,
      });
    }

    for (const ct of contacts) {
      if (!ct.email?.trim()) continue;
      const em = ct.email.trim();
      if (seen.has(em.toLowerCase())) continue;
      seen.add(em.toLowerCase());
      items.push({
        email: em,
        label: `${ct.fullName}${ct.jobTitle ? ` — ${ct.jobTitle}` : ''}`,
      });
    }

    return items;
  }, [company.email, companyName, contacts, locale]);

  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [scheduleFollowUp, setScheduleFollowUp] = useState(true);
  const [nextStep, setNextStep] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const defaultEmail =
      initialRecipientEmail?.trim() ||
      knownRecipients[0]?.email ||
      '';
    setToEmail(defaultEmail);
    setSelectedPreset(
      knownRecipients.some((r) => r.email.toLowerCase() === defaultEmail.toLowerCase())
        ? defaultEmail
        : '__custom__',
    );

    const defaultTpl = (locale === 'ar' ? EMAIL_TEMPLATES[0] : EMAIL_TEMPLATES[2]) ?? EMAIL_TEMPLATES[0];
    if (defaultTpl) {
      setSubject(defaultTpl.subject(companyName));
      setBody(defaultTpl.body(companyName, locationText, company.demoUrl));
    }

    const threeDays = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    setDueAt(threeDays.toISOString().slice(0, 10));
    setScheduleFollowUp(true);
    setNextStep(
      locale === 'ar'
        ? 'متابعة رد البريد الإلكتروني'
        : 'Follow up on sent email',
    );
  }, [open, initialRecipientEmail, knownRecipients, companyName, locationText, company.demoUrl, locale]);

  const mailtoHref = useMemo(() => {
    if (!toEmail.trim()) return '#';
    const params = new URLSearchParams();
    if (subject.trim()) params.set('subject', subject.trim());
    if (body.trim()) params.set('body', body.trim());
    return `mailto:${encodeURIComponent(toEmail.trim())}?${params.toString()}`;
  }, [toEmail, subject, body]);

  const applyTemplate = (tpl: EmailTemplate) => {
    setSubject(tpl.subject(companyName));
    setBody(tpl.body(companyName, locationText, company.demoUrl));
  };

  const logEmailActivity = async (outcomeText: string) => {
    if (!user) return;
    const summaryPrefix = `${t('email.activityPrefix')}: ${subject.trim()} → ${toEmail.trim()}`;
    const trimmedBody = body.trim();
    const summary = `${summaryPrefix}\n${trimmedBody}`.slice(0, 980);

    await createActivity(user.uid, user.email || user.uid, {
      companyId: company.id,
      companyName,
      type: 'email',
      summary,
      outcome: outcomeText.slice(0, 950),
      nextStep: scheduleFollowUp && nextStep.trim() ? nextStep.trim() : null,
      occurredAt: new Date(),
      dueAt: scheduleFollowUp && dueAt ? dateTimeInTimezoneToUtc(dueAt, '10:00', timezone) : null,
      isCompleted: !(scheduleFollowUp && Boolean(dueAt)),
    });
  };

  const handleSendAndLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const cleanTo = toEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      setErrorMsg(t('email.invalidRecipient'));
      return;
    }

    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/email/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          to: cleanTo,
          subject: subject.trim(),
          body: body.trim(),
          replyTo: user.email || undefined,
          companyName,
        }),
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        sent?: boolean;
        mode?: string;
        id?: string;
        error?: string;
      };

      if (!resp.ok) {
        throw new Error(payload.error || `Failed (${resp.status})`);
      }

      if (payload.sent) {
        await logEmailActivity(
          `${t('email.deliveredOutcome')}${payload.id ? ` (${payload.id})` : ''}`,
        );
        showToast(t('email.sentSuccess'));
      } else {
        triggerMailtoClient(mailtoHref);
        await logEmailActivity(t('email.handoffOutcome'));
        showToast(t('email.handoffSuccess'));
      }

      onLogged();
      onClose();
    } catch (err) {
      setErrorMsg(formatAppError(err, locale));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogOnly = async () => {
    if (!user) return;
    setErrorMsg(null);

    const cleanTo = toEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      setErrorMsg(t('email.invalidRecipient'));
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setErrorMsg(t('email.subjectBodyRequired'));
      return;
    }

    setSubmitting(true);
    try {
      await logEmailActivity(t('email.manualLoggedOutcome'));
      showToast(t('email.loggedSuccess'));
      onLogged();
      onClose();
    } catch (err) {
      setErrorMsg(formatAppError(err, locale));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('email.composeTitle')}
      subtitle={`${companyName}${locationText ? ` · ${locationText}` : ''}`}
      maxWidthClass="max-w-2xl"
    >
      <Form onSubmit={(e) => void handleSendAndLog(e)} className="space-y-[var(--space-4)]">
        {errorMsg && (
          <div className="crm-alert" data-tone="error">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-[var(--space-3)]">
          {knownRecipients.length > 0 && (
            <FormField label={t('email.savedRecipients')} className="flex-1 min-w-[var(--control-min-width)]">
              <Select
                value={selectedPreset}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPreset(val);
                  if (val !== '__custom__') {
                    setToEmail(val);
                  }
                }}
              >
                {knownRecipients.map((r) => (
                  <option key={r.email} value={r.email}>
                    {r.label} ({r.email})
                  </option>
                ))}
                <option value="__custom__">{t('email.customRecipient')}</option>
              </Select>
            </FormField>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger>
              <Button variant="secondary" size="sm" type="button" className="h-9">
                <FileText className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('email.templates')}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel>{t('email.chooseTemplate')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {EMAIL_TEMPLATES.map((tpl) => (
                <DropdownMenuItem key={tpl.id} onClick={() => applyTemplate(tpl)}>
                  <Mail className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  <span className="truncate">
                    {locale === 'ar' ? tpl.labelAr : tpl.labelEn}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <FormField label={t('email.to')} required>
          <Input
            dir="ltr"
            type="email"
            value={toEmail}
            onChange={(e) => {
              setToEmail(e.target.value);
              setSelectedPreset('__custom__');
            }}
            placeholder="reservations@hotel.com"
            required
          />
        </FormField>

        <FormField label={t('email.subject')} required>
          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={250}
            required
          />
        </FormField>

        <FormField label={t('email.body')} required>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="min-h-[var(--email-body-min-block)] leading-relaxed"
            required
          />
        </FormField>

        <div className="crm-stack crm-card p-[var(--space-4)]" data-space="loose" data-surface="canvas">
          <label className="flex items-center gap-[var(--space-3)] text-xs font-medium text-[var(--foreground)] cursor-pointer">
            <Checkbox
              checked={scheduleFollowUp}
              onCheckedChange={setScheduleFollowUp}
            />
            <span>{t('email.scheduleFollowUp')}</span>
          </label>

          {scheduleFollowUp && (
            <div className="pt-[var(--space-1)] crm-grid-2">
              <FormField label={t('activities.nextStep')}>
                <Input
                  value={nextStep}
                  onChange={(e) => setNextStep(e.target.value)}
                />
              </FormField>
              <FormField label={t('activities.dueAt')}>
                <DatePicker
                  value={dueAt}
                  onChange={setDueAt}
                />
              </FormField>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] pt-[var(--space-3)] border-t border-[var(--border)]">
          {toEmail.trim() ? (
            <a
              href={mailtoHref}
              className="inline-flex items-center gap-[var(--space-2)] text-xs text-[var(--muted-foreground)] hover:text-[var(--accent-text)]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t('email.openInMailApp')}</span>
            </a>
          ) : (
            <span />
          )}

          <div className="crm-row">
            <Button variant="secondary" size="sm" type="button" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              type="button"
              loading={submitting}
              onClick={() => void handleLogOnly()}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{t('email.logOnly')}</span>
            </Button>
            <Button size="sm" type="submit" loading={submitting}>
              <Send className="w-3.5 h-3.5" />
              <span>{t('email.sendAndLog')}</span>
            </Button>
          </div>
        </div>
      </Form>
    </Dialog>
  );
}
