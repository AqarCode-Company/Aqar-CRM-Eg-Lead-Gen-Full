import React, { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Form } from '@aqar/ui/form';
import { Button, Checkbox, Dialog, FormField, Input, Select } from '@aqar/ui/primitives';
import { useToast } from '@aqar/ui/toast';
import { createContact, updateContact } from '../crm/crmService';
import type { Contact } from '../crm/types';

interface ContactFormDialogProps {
  open: boolean;
  onClose: () => void;
  companyId: string;
  /** The country's dialling code, for turning a local number into an international one. */
  callingCode: string;
  /** The contact being edited, or null to add a new one. */
  contact: Contact | null;
  onSaved: () => void | Promise<void>;
}

/** Add a contact to a company, or edit one it already has. */
export function ContactFormDialog({
  open,
  onClose,
  companyId,
  callingCode,
  contact,
  onSaved,
}: ContactFormDialogProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [hasWhatsapp, setHasWhatsapp] = useState(true);
  const [preferredLanguage, setPreferredLanguage] = useState<'ar' | 'en'>('ar');
  const [isPrimary, setIsPrimary] = useState(false);
  const [busy, setBusy] = useState(false);

  // Seeded on every open, so a second contact never starts from the first one's choices.
  useEffect(() => {
    if (!open) return;
    setFullName(contact?.fullName ?? '');
    setJobTitle(contact?.jobTitle ?? '');
    setPhone(contact?.phone ?? contact?.phoneE164 ?? '');
    setEmail(contact?.email ?? '');
    setHasWhatsapp(contact?.hasWhatsapp ?? true);
    setPreferredLanguage(contact?.preferredLanguage ?? 'ar');
    setIsPrimary(contact?.isPrimary ?? false);
  }, [open, contact]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    const input = {
      companyId,
      fullName,
      jobTitle: jobTitle.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      hasWhatsapp,
      preferredLanguage,
      isPrimary,
    };
    try {
      if (contact) {
        await updateContact(user.uid, user.email || user.uid, contact, input, callingCode);
        showToast(locale === 'ar' ? 'تم تحديث جهة الاتصال' : 'Contact updated');
      } else {
        await createContact(user.uid, user.email || user.uid, input, callingCode);
        showToast(locale === 'ar' ? 'تمت إضافة جهة الاتصال' : 'Contact added');
      }
      onClose();
      await onSaved();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={contact ? `${t('common.edit')}: ${contact.fullName}` : t('contacts.addContact')}
      maxWidthClass="max-w-md"
    >
      <Form onSubmit={(e) => void handleSubmit(e)} className="space-y-[var(--space-3)]">
        <FormField label={t('contacts.fullName')} required>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </FormField>
        <FormField label={t('contacts.jobTitle')}>
          <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
        </FormField>
        <FormField label={t('companies.phone')}>
          <Input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </FormField>
        <FormField label={t('companies.email')}>
          <Input dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <FormField label={t('contacts.preferredLanguage')}>
          <Select value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value as 'ar' | 'en')}>
            <option value="ar">{t('common.arabic')}</option>
            <option value="en">{t('common.english')}</option>
          </Select>
        </FormField>
        <div className="crm-row pt-[var(--space-1)] text-xs" data-wrap="false" data-space="relaxed">
          <label className="crm-row cursor-pointer" data-wrap="false">
            <Checkbox checked={hasWhatsapp} onCheckedChange={setHasWhatsapp} />
            <span>{t('contacts.hasWhatsapp')}</span>
          </label>
          <label className="crm-row cursor-pointer" data-wrap="false">
            <Checkbox checked={isPrimary} onCheckedChange={setIsPrimary} />
            <span>{t('contacts.isPrimary')}</span>
          </label>
        </div>
        <div className="crm-row pt-[var(--space-3)] border-t border-[var(--border)]" data-wrap="false" data-justify="end">
          <Button variant="secondary" size="sm" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </div>
      </Form>
    </Dialog>
  );
}
