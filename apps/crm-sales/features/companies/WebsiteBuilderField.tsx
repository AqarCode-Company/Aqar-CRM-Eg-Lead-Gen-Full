import { useEffect, useMemo, useState } from 'react';
import { Building2, X } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { normalizeArabicText } from '@aqar/shared-utils';
import {
  createCompetitor,
  getCompanyWebsiteBuilder,
  listCompetitors,
  removeCompanyWebsiteBuilder,
  setCompanyWebsiteBuilder,
  type WebsiteBuilderLink,
} from '../crm/websiteBuilderService';
import type { Competitor, CompetitorType } from '../crm/websiteBuilderTypes';
import { useToast } from '@aqar/ui/toast';
import { Button, Dialog, FormField, Input, Select } from '@aqar/ui/primitives';
import { fetchRecordCard } from '@aqar/api-client';
import { RecordName } from '@aqar/ui/shell';

/**
 * "الشركة المنفذة للموقع" on a company record.
 *
 * The picker searches the competitors already in the workspace by Arabic or English name, and it
 * creates a new one inline when the builder is not on the list, so recording who built a hotel's
 * site never means leaving the hotel's page. Every link is a human statement: nothing is inferred.
 */
export function WebsiteBuilderField({
  companyId,
  onChanged,
}: {
  companyId: string;
  onChanged?: () => void;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { showToast } = useToast();
  const [link, setLink] = useState<WebsiteBuilderLink | null>(null);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<CompetitorType>('agency');
  const [newWebsite, setNewWebsite] = useState('');

  const load = async () => {
    if (!user) return;
    try {
      setLink(await getCompanyWebsiteBuilder(user.uid, companyId));
    } catch (err) {
      setError(formatAppError(err, 'ar'));
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, companyId]);

  const openPicker = async () => {
    if (!user) return;
    setOpen(true);
    setError(null);
    if (competitors.length === 0) {
      setCompetitors(await listCompetitors(user.uid, {}));
    }
  };

  const filtered = useMemo(() => {
    const needle = normalizeArabicText(search);
    if (!needle) return competitors.slice(0, 8);
    return competitors
      .filter((competitor) =>
        normalizeArabicText(
          [competitor.displayName, competitor.nameAr, competitor.nameEn].filter(Boolean).join(' '),
        ).includes(needle),
      )
      .slice(0, 8);
  }, [competitors, search]);

  const choose = async (competitorId: string) => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await setCompanyWebsiteBuilder(user.uid, companyId, competitorId, user.email ?? user.uid);
      await load();
      setOpen(false);
      setSearch('');
      showToast(t('competitors.builderSaved'), 'success');
      onChanged?.();
    } catch (err) {
      setError(formatAppError(err, 'ar'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-card p-[var(--space-4)]">
      <div className="crm-row" data-justify="between">
        <div className="min-w-0">
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('competitors.builderLabel')}
          </p>
          <p className="mt-[var(--space-1)] text-sm font-medium">
            {link ? (
              <RecordName kind="competitor" id={link.competitorId} name={link.competitorName} load={fetchRecordCard} />
            ) : (
              t('competitors.builderNone')
            )}
          </p>
        </div>
        <div className="crm-row" data-wrap="false">
          <Button variant="outline" size="sm" onClick={openPicker}>
            <Building2 className="me-[var(--space-1)] h-3.5 w-3.5" />
            {link ? t('competitors.builderChange') : t('competitors.builderPick')}
          </Button>
          {link && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('competitors.builderRemove')}
              title={t('competitors.builderRemove')}
              onClick={async () => {
                if (!user || !link) return;
                setBusy(true);
                try {
                  await removeCompanyWebsiteBuilder(user.uid, link.linkId, user.email ?? user.uid);
                  setLink(null);
                  showToast(t('competitors.builderRemoved'), 'success');
                  onChanged?.();
                } finally {
                  setBusy(false);
                }
              }}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      {error && <p className="mt-[var(--space-2)] text-xs text-[var(--error-text)]">{error}</p>}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('competitors.builderPick')}
        closeLabel={t('common.close')}
        footer={
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                setNewName(search);
                setCreateOpen(true);
              }}
            >
              {t('competitors.builderCreateNew')}
            </Button>
          </div>
        }
      >
        <div className="crm-stack" data-space="loose">
          <Input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('competitors.builderSearch')}
          />
          <ul className="max-h-64 space-y-[var(--space-1)] overflow-y-auto">
            {filtered.length === 0 && (
              <li className="px-[var(--space-2)] py-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
                {t('competitors.builderNoMatch')}
              </li>
            )}
            {filtered.map((competitor) => (
              <li key={competitor.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void choose(competitor.id)}
                  className="w-full rounded-[var(--radius-card)] px-[var(--space-2)] py-[var(--space-2)] text-start text-sm hover:bg-[var(--surface-muted)]"
                >
                  {competitor.displayName}
                  {/* The second name is a translation, not a repeat: skip it when it says the same thing. */}
                  {competitor.nameEn &&
                    normalizeArabicText(competitor.nameEn) !==
                      normalizeArabicText(competitor.displayName) && (
                      <span className="ms-[var(--space-2)] text-2xs text-[var(--muted-foreground)]">
                        {competitor.nameEn}
                      </span>
                    )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Dialog>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('competitors.builderCreateNew')}
        closeLabel={t('common.close')}
        footer={
          <div className="crm-row" data-justify="end">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={busy}
              disabled={!newName.trim()}
              onClick={async () => {
                if (!user) return;
                setBusy(true);
                setError(null);
                try {
                  const id = await createCompetitor(
                    user.uid,
                    {
                      displayName: newName.trim(),
                      competitorType: newType,
                      website: newWebsite.trim() || null,
                    },
                    user.email ?? user.uid,
                  );
                  setCompetitors(await listCompetitors(user.uid, {}));
                  setCreateOpen(false);
                  setOpen(false);
                  await choose(id);
                } catch (err) {
                  setError(formatAppError(err, 'ar'));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('common.save')}
            </Button>
          </div>
        }
      >
        <div className="crm-stack" data-space="loose">
          <FormField label={t('competitors.columnName')} required>
            <Input value={newName} onChange={(event) => setNewName(event.target.value)} />
          </FormField>
          <FormField label={t('competitors.fieldType')}>
            <Select
              value={newType}
              onChange={(event) => setNewType(event.target.value as CompetitorType)}
            >
              <option value="agency">{t('competitors.typeAgency')}</option>
              <option value="saas_local">{t('competitors.typeSaasLocal')}</option>
              <option value="saas_foreign">{t('competitors.typeSaasForeign')}</option>
              <option value="freelancer">{t('competitors.typeFreelancer')}</option>
              <option value="reseller">{t('competitors.typeReseller')}</option>
              <option value="other">{t('competitors.typeOther')}</option>
            </Select>
          </FormField>
          <FormField label={t('competitors.fieldWebsite')}>
            <Input dir="ltr" value={newWebsite} onChange={(event) => setNewWebsite(event.target.value)} />
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}
