'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError, normalizeDigits } from '@aqar/shared-utils';

import { createResearchOpportunity, getResearchReferences, searchResearchCompanies, stageName, type ResearchCompany, type ResearchReferences } from './researchCrm';

import type { CompetitorFinding } from './types';
import { useToast } from '@aqar/ui/toast';
import { Button, Dialog, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';

/**
 * Turning an approved finding into a real opportunity.
 *
 * It writes through the same `createOpportunity` the CRM uses for a hand-typed opportunity, so the
 * record lands in the pipeline with the same fields and the same audit entry. The button only
 * appears for an approved finding, and nothing here runs on its own.
 */
export function ConvertFindingDialog({
  finding,

  open,
  onClose,
  onConverted,
}: {
  finding: CompetitorFinding | null;

  open: boolean;
  onClose: () => void;
  onConverted: () => void;
}) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<ResearchCompany[]>([]);
  const [company, setCompany] = useState<ResearchCompany | null>(null);
  const [sectorId, setSectorId] = useState('');
  const [stageCode, setStageCode] = useState('');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [refs, setRefs] = useState<ResearchReferences | null>(null);
  const sectors = refs?.sectors ?? [];
  const selectedSector = sectorId || company?.sectorId || '';
  const stages = (refs?.pipelineStages ?? []).filter(
    (stage) => stage.outcomeType === 'open' && stage.sectorId === selectedSector,
  );
  const selectedStage = stages.find((stage) => stage.code === stageCode) ?? stages[0];
  useEffect(() => {
    setCompany(null);
    setSectorId('');
    setStageCode('');
    setTitle('');
    setValue('');
    setNotes('');
    setResults([]);
    setSearch('');
    setError(null);
  }, [finding?.id]);
  useEffect(() => {
    if (!open || !user) return;
    let current = true;
    void getResearchReferences(user.uid).then((next) => {
      if (current) setRefs(next);
    }).catch((err) => {
      if (current) setError(formatAppError(err, locale));
    });
    return () => { current = false; };
  }, [open, user, locale]);

  const searchCompanies = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      setResults(await searchResearchCompanies(search.trim()));
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };

  // An amount typed in Arabic digits is the same amount. Text that is not a number is refused in the
  // form: stripping it down to nothing would have recorded the deal as worth zero.
  const amount = normalizeDigits(value).replace(/[,٬\s]/g, '').replace('٫', '.');
  const amountValid = !amount || /^\d+(\.\d+)?$/.test(amount);
  const estimatedValue = amount ? Number(amount) : null;

  const submit = async () => {
    if (!user || !finding || !company || !amountValid) return;
    setBusy(true);
    setError(null);
    try {
      if (!selectedSector || !selectedStage) {
        throw new Error(locale === 'ar' ? 'اختر قطاعًا ومرحلة مفتوحة' : 'Select a sector and an open stage');
      }
      await createResearchOpportunity(user.uid, user.email ?? user.uid, finding.id, {
        companyId: company.id,
        companyName: company.nameAr ?? company.nameEn ?? company.id,
        sectorId: selectedSector,
        title: title.trim() || finding.title,
        stageCode: selectedStage?.code ?? '',
        stageId: selectedStage?.id ?? null,
        estimatedValue,
        notes: notes.trim() || finding.detail,
      });
      showToast(t('competitors.convertDone'), 'success');
      onConverted();
      onClose();
    } catch (err) {
      setError(formatAppError(err, locale));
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
          <Button loading={busy} disabled={!company || !amountValid} onClick={submit}>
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
                      {stageName(refs, item.currentStageCode, locale)}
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
            <Select value={selectedSector} onChange={(event) => { setSectorId(event.target.value); setStageCode(''); }}>
              <option value="">—</option>
              {sectors.map((sector) => (
                <option key={sector.id} value={sector.id}>
                  {locale === 'ar' ? sector.nameAr : sector.nameEn}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('competitors.convertStage')}>
            <Select value={selectedStage?.code ?? ''} onChange={(event) => setStageCode(event.target.value)}>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.code}>
                  {locale === 'ar' ? stage.nameAr : stage.nameEn}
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
        <FormField label={t('competitors.convertValue')} error={amountValid ? undefined : t('competitors.convertValueInvalid')}>
          <Input dir="ltr" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.convertNotes')}>
          <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </FormField>
        {error && <p className="text-xs text-[var(--error-text)]">{error}</p>}
      </div>
    </Dialog>
  );
}
