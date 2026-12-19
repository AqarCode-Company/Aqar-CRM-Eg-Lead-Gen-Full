import { useMemo, useState } from 'react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { normalizeArabicText } from '../../lib/normalization';
import { createOpportunity, listCompaniesPage } from '../../services/crmService';
import { reviewFinding } from '../../services/competitorService';
import type { Company, PipelineStage, ReferenceDataBundle, Sector } from '../../types/crm';
import type { CompetitorFinding } from '../../types/competitor';
import { useToast } from '../../components/feedback/ToastContext';
import { Button, Dialog, FormField, Input, Select, Textarea } from '../../components/ui/Primitives';

/**
 * Turning an approved finding into a real opportunity.
 *
 * It writes through the same `createOpportunity` the CRM uses for a hand-typed opportunity, so the
 * record lands in the pipeline with the same fields and the same audit entry. The button only
 * appears for an approved finding, and nothing here runs on its own.
 */
export function ConvertFindingDialog({
  finding,
  refs,
  open,
  onClose,
  onConverted,
}: {
  finding: CompetitorFinding | null;
  refs: ReferenceDataBundle | null;
  open: boolean;
  onClose: () => void;
  onConverted: () => void;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [sectorId, setSectorId] = useState('');
  const [stageCode, setStageCode] = useState('');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sectors: Sector[] = refs?.sectors ?? [];
  const stages: PipelineStage[] = useMemo(
    () => (refs?.pipelineStages ?? []).filter((stage) => stage.outcomeType === 'open'),
    [refs],
  );

  const searchCompanies = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const page = await listCompaniesPage(user.uid, {
        filters: { search: search.trim() },
        page: 0,
        pageSize: 8,
        sortBy: 'name',
        sortDir: 'asc',
        locale: 'ar',
      });
      setResults(page.items);
    } catch (err) {
      setError(formatAppError(err, 'ar'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!user || !finding || !company) return;
    setBusy(true);
    setError(null);
    try {
      const opportunityId = await createOpportunity(user.uid, user.email ?? user.uid, {
        companyId: company.id,
        companyName: company.nameAr ?? company.nameEn ?? company.id,
        sectorId: sectorId || company.sectorId || sectors[0]?.id || '',
        title: title.trim() || finding.title,
        stageCode: stageCode || stages[0]?.code || 'new',
        stageId: stages.find((stage) => stage.code === (stageCode || stages[0]?.code))?.id ?? null,
        estimatedValue: value.trim() ? Number(value.replace(/[^0-9.]/g, '')) : null,
        currency: 'EGP',
        probability: null,
        notes: notes.trim() || finding.detail,
        status: 'open',
      });
      await reviewFinding(user.uid, finding.id, 'converted', user.email ?? user.uid, opportunityId);
      showToast(t('competitors.convertDone'), 'success');
      onConverted();
      onClose();
    } catch (err) {
      setError(formatAppError(err, 'ar'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('competitors.convertTitle')}
      closeLabel={t('common.close')}
      footer={
        <div className="crm-row" data-justify="end">
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} disabled={!company} onClick={submit}>
            {t('competitors.convertAction')}
          </Button>
        </div>
      }
    >
      <div className="crm-stack" data-space="loose">
        <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs">
          {finding?.title}
        </p>
        <FormField label={t('competitors.convertCompany')} required>
          <div className="crm-row" data-wrap="false" data-align="stretch">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('competitors.convertSearchCompany')}
            />
            <Button variant="secondary" loading={busy} onClick={searchCompanies}>
              {t('common.search')}
            </Button>
          </div>
        </FormField>
        {results.length > 0 && (
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] p-1">
            {results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setCompany(item);
                    setSectorId(item.sectorId ?? '');
                  }}
                  className={`w-full rounded-md px-2 py-1.5 text-start text-xs hover:bg-[var(--surface-muted)] ${
                    company?.id === item.id ? 'bg-[var(--surface-muted)] font-semibold' : ''
                  }`}
                >
                  {item.nameAr ?? item.nameEn ?? item.id}
                  {item.currentStageCode && (
                    <span className="ms-2 text-2xs text-[var(--muted-foreground)]">
                      {item.currentStageCode}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        {company && (
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('competitors.convertChosen')}: {company.nameAr ?? company.nameEn ?? company.id}
          </p>
        )}
        <div className="crm-grid-2">
          <FormField label={t('competitors.convertSector')}>
            <Select value={sectorId} onChange={(event) => setSectorId(event.target.value)}>
              <option value="">—</option>
              {sectors.map((sector) => (
                <option key={sector.id} value={sector.id}>
                  {sector.nameAr}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('competitors.convertStage')}>
            <Select value={stageCode} onChange={(event) => setStageCode(event.target.value)}>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.code}>
                  {stage.nameAr}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <FormField label={t('competitors.convertOpportunityTitle')}>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={finding?.title ?? ''}
          />
        </FormField>
        <FormField label={t('competitors.convertValue')}>
          <Input dir="ltr" value={value} onChange={(event) => setValue(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.convertNotes')}>
          <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </FormField>
        {error && <p className="text-xs text-[var(--error-text)]">{error}</p>}
      </div>
    </Dialog>
  );
}
