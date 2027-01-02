import { StepList } from '@aqar/ui/workspace';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CardTitle } from '@aqar/ui/primitives';
import { AlertCircle, ClipboardPaste, Download, FileSpreadsheet, Link2, RotateCcw, Upload } from 'lucide-react';
import { CAIRO_HOSPITALITY_LEADS_TSV } from './cairoHospitalityLeads';
import { CAIRO_VENUES_LEADS_TSV } from './cairoVenuesLeads';
import { GHARBIA_HOSPITALITY_LEADS_TSV } from './gharbiaHospitalityLeads';
import { GHARBIA_VENUES_LEADS_TSV } from './gharbiaVenuesLeads';
import { GHARBIA_REAL_ESTATE_LEADS_TSV } from './gharbiaRealEstateLeads';
import { GHARBIA_REAL_ESTATE_COVERAGE_TSV } from './gharbiaRealEstateCoverage';
import { BEHEIRA_TRAVEL_LEADS_TSV } from './beheiraTravelLeads';
import { GHARBIA_TRAVEL_LEADS_TSV } from './gharbiaTravelLeads';
import { GHARBIA_CLIENT_OPPORTUNITY_PROFILES } from './gharbiaClientOpportunityAnalysis';
import { MENOUFIA_HOSPITALITY_LEADS_TSV } from './menoufiaHospitalityLeads';
import { MENOUFIA_REAL_ESTATE_COVERAGE_TSV } from './menoufiaRealEstateCoverage';
import { MENOUFIA_REAL_ESTATE_LEADS } from './menoufiaRealEstateLeads';
import { buildMenoufiaVenuesImport } from './menoufiaVenuesImport';
import { MENOUFIA_TRAVEL_LEADS_TSV } from './menoufiaTravelLeads';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { exportRowsToCsv, sanitizeSpreadsheetCell } from '../crm/export-utils';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import {
  AnalyzedImportRow,
  analyzeImportRows,
  CrmImportField,
  DuplicateResolution,
  executeImportBatch,
  fetchPublicGoogleSheet,
  listImportBatches,
  listMappingTemplates,
  ParsedSpreadsheetData,
  parsePastedTableText,
  parseSpreadsheetFile,
  saveMappingTemplate,
  suggestColumnMapping,
  switchWorkbookSheet,
  undoImportBatch,
} from './importService';
import { canUndoBatch, importCopy, importErrorText, importIssueText } from './importCopy';
import type { ImportBatch, MappingTemplate, ReferenceDataBundle } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { Table } from '@aqar/ui/controls';
import { Button, Card, ConfirmationDialog, Dialog, FormField, Input, LoadingState, Select, StatusText, Textarea } from '@aqar/ui/primitives';
import { FilePicker } from '@aqar/ui/file-picker';

import { Form } from '@aqar/ui/form';
import { PageHeader } from '@aqar/ui/page-header';

const CAIRO_VENUES_LEAD_COUNT = CAIRO_VENUES_LEADS_TSV.split('\n').length - 1;
/** A trailing newline would count as a row, so the count skips blank lines. */
const leadRowCount = (tsv: string) => tsv.split('\n').filter((line) => line.trim()).length - 1;
const GHARBIA_HOSPITALITY_LEAD_COUNT = leadRowCount(GHARBIA_HOSPITALITY_LEADS_TSV);
const GHARBIA_VENUES_LEAD_COUNT = leadRowCount(GHARBIA_VENUES_LEADS_TSV);
const GHARBIA_REAL_ESTATE_LEAD_COUNT = leadRowCount(GHARBIA_REAL_ESTATE_LEADS_TSV);
const GHARBIA_REAL_ESTATE_COVERAGE_CELLS = leadRowCount(GHARBIA_REAL_ESTATE_COVERAGE_TSV);
const GHARBIA_TRAVEL_LEAD_COUNT = leadRowCount(GHARBIA_TRAVEL_LEADS_TSV);
const BEHEIRA_TRAVEL_LEAD_COUNT = leadRowCount(BEHEIRA_TRAVEL_LEADS_TSV);
const MENOUFIA_HOSPITALITY_LEAD_COUNT = leadRowCount(MENOUFIA_HOSPITALITY_LEADS_TSV);
const MENOUFIA_TRAVEL_LEAD_COUNT = leadRowCount(MENOUFIA_TRAVEL_LEADS_TSV);
// The Menoufia real-estate file keeps its rows as tab-joined lines with no header, so the
// header the import maps against is carried here instead of in the data file.
const MENOUFIA_REAL_ESTATE_LEADS_HEADER = ['الاسم', 'النوع', 'العنوان', 'الوحدة', 'القسم/الحي', 'الهاتف', 'الموقع/فيسبوك', 'التقييم', 'عدد المراجعات', 'حالة التوثيق', 'المصدر', 'التاريخ', 'ملاحظات'];
const MENOUFIA_REAL_ESTATE_LEADS_TSV = [MENOUFIA_REAL_ESTATE_LEADS_HEADER.join('\t'), ...MENOUFIA_REAL_ESTATE_LEADS].join('\n');
const MENOUFIA_REAL_ESTATE_LEAD_COUNT = leadRowCount(MENOUFIA_REAL_ESTATE_LEADS_TSV);
const MENOUFIA_REAL_ESTATE_COVERAGE_CELLS = leadRowCount(MENOUFIA_REAL_ESTATE_COVERAGE_TSV);
const MENOUFIA_VENUES_LEADS_TSV = buildMenoufiaVenuesImport();
const MENOUFIA_VENUES_LEAD_COUNT = leadRowCount(MENOUFIA_VENUES_LEADS_TSV);

/**
 * The sector each shipped lead batch belongs to. A batch with no sector of its own is listed as
 * `undefined` on purpose: switching to it must clear the sector, not inherit the last batch's.
 */
export const LEAD_PRESET_SECTORS = {
  cairoHospitality: 'hotels',
  cairoVenues: 'venues_events',
  gharbiaHospitality: 'hotels',
  gharbiaVenues: 'venues_events',
  gharbiaTravel: 'travel',
  beheiraTravel: 'travel',
  menoufiaHospitality: 'hotels',
  menoufiaTravel: 'travel',
  gharbiaRealEstate: 'real_estate',
  menoufiaRealEstate: 'real_estate',
  menoufiaVenues: 'venues_events',
} as const;

export type LeadPresetSector = (typeof LEAD_PRESET_SECTORS)[keyof typeof LEAD_PRESET_SECTORS];

/**
 * The sector a preset switch must leave selected.
 *
 * The preset decides on every switch, not only when nothing is chosen yet: a preset with a sector
 * of its own selects it even when another sector is already selected, and a preset without one
 * clears the selection so the previous batch's sector cannot follow the new rows into the import.
 */
export function presetSectorId(
  sectors: ReadonlyArray<{ id: string; code?: string | null }>,
  sectorCode: LeadPresetSector,
): string {
  if (!sectorCode) return '';
  const match = sectors.find((sector) => sector.code === sectorCode || sector.id === `sec_${sectorCode}`);
  return match ? match.id : '';
}

interface ImportsViewProps {
  refs: ReferenceDataBundle;
  timezone: string;
  onDataChanged: () => void;
}

const CRM_FIELD_OPTIONS: Array<{ value: CrmImportField; labelAr: string; labelEn: string }> = [
  { value: 'ignore', labelAr: 'تجاهل العمود', labelEn: 'Ignore Column' },
  { value: 'nameAr', labelAr: 'اسم الشركة / الفندق', labelEn: 'Company Name' },
  { value: 'nameEn', labelAr: 'اسم الشركة (إنجليزي)', labelEn: 'Company Name (EN)' },
  { value: 'phone', labelAr: 'التليفون الأساسي', labelEn: 'Primary Phone' },
  { value: 'mobileWhatsapp', labelAr: 'موبايل / واتساب', labelEn: 'Mobile / WhatsApp' },
  { value: 'email', labelAr: 'البريد الإلكتروني', labelEn: 'Email' },
  { value: 'website', labelAr: 'الموقع الإلكتروني', labelEn: 'Website' },
  { value: 'demoUrl', labelAr: 'رابط الديمو (Demo URL)', labelEn: 'Demo URL' },
  { value: 'websiteStatus', labelAr: 'حالة الموقع', labelEn: 'Website Status' },
  { value: 'regionLabel', labelAr: 'المنطقة / المدينة', labelEn: 'Region / City' },
  { value: 'address', labelAr: 'العنوان', labelEn: 'Address' },
  { value: 'propertyType', labelAr: 'نوع المنشأة', labelEn: 'Property Type' },
  { value: 'roomCount', labelAr: 'عدد الغرف', labelEn: 'Room Count' },
  { value: 'otaPlatforms', labelAr: 'منصات الحجز (OTA)', labelEn: 'OTA / Booking Platforms' },
  { value: 'googleRating', labelAr: 'تقييم Google', labelEn: 'Google Rating' },
  { value: 'reviewCount', labelAr: 'عدد المراجعات', labelEn: 'Review Count' },
  { value: 'verificationStatus', labelAr: 'حالة التوثيق', labelEn: 'Verification Status' },
  { value: 'sourceLabel', labelAr: 'المصدر', labelEn: 'Source' },
  { value: 'notes', labelAr: 'ملاحظات / الزاوية', labelEn: 'Notes / Angle' },
  { value: 'contactName', labelAr: 'اسم المسؤول', labelEn: 'Contact Name' },
  { value: 'contactTitle', labelAr: 'المسمى الوظيفي', labelEn: 'Contact Title' },
];

export function ImportsView({ refs, timezone, onDataChanged }: ImportsViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const copy = importCopy(locale);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [parsed, setParsed] = useState<ParsedSpreadsheetData | null>(null);
  const [sheetUrl, setSheetUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [mapping, setMapping] = useState<Record<string, CrmImportField>>({});
  const [templates, setTemplates] = useState<MappingTemplate[]>([]);
  const [saveTplOpen, setSaveTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');

  const [defaultSectorId, setDefaultSectorId] = useState(refs.sectors[0]?.id ?? '');
  // Set once the sector has been decided on purpose (a preset switch or a manual pick), so the
  // fallback below never fills a cleared sector back in with the first one.
  const sectorChosen = useRef(false);
  const [defaultCountryId, setDefaultCountryId] = useState(refs.countries[0]?.id ?? '');
  const [defaultRegionId, setDefaultRegionId] = useState('');

  const [analyzed, setAnalyzed] = useState<AnalyzedImportRow[]>([]);
  const [analyzedPage, setAnalyzedPage] = useState(1);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [lastBatch, setLastBatch] = useState<ImportBatch | null>(null);

  const [importError, setImportError] = useState<string | null>(null);

  const [history, setHistory] = useState<ImportBatch[]>([]);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [undoTarget, setUndoTarget] = useState<ImportBatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestGuard] = useState(createRequestSequenceGuard);
  const [metaAbort] = useState(createAbortableRequestController);
  const [importController, setImportController] = useState<AbortController | null>(null);
  const [parseController, setParseController] = useState<AbortController | null>(null);
  const [parseProgress, setParseProgress] = useState(0);
  const [analysisController, setAnalysisController] = useState<AbortController | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState(0);

  const loadMeta = async () => {
    const signal = metaAbort.begin();
    if (!user) {
      setHistory([]);
      setTemplates([]);
      setLoadingHistory(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoadingHistory(true);
    try {
      const [batches, tpls] = await Promise.all([
        listImportBatches(user.uid, signal),
        listMappingTemplates(user.uid, signal),
      ]);
      if (!requestGuard.isCurrent(requestId)) return;
      setHistory(batches);
      setTemplates(tpls);
      setHistoryFailed(false);
    } catch {
      // "No data" would read as "nothing was ever imported", so the failure is said as one.
      if (requestGuard.isCurrent(requestId)) setHistoryFailed(true);
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadMeta();
    return () => {
      metaAbort.abort();
      requestGuard.invalidate();
    };
  }, [user?.uid]);

  useEffect(() => () => importController?.abort(), [importController]);
  useEffect(() => () => parseController?.abort(), [parseController]);
  useEffect(() => () => analysisController?.abort(), [analysisController]);

  useEffect(() => {
    if (!defaultSectorId && !sectorChosen.current && refs.sectors[0]) setDefaultSectorId(refs.sectors[0].id);
    if (!defaultCountryId && refs.countries[0]) setDefaultCountryId(refs.countries[0].id);
  }, [refs, defaultSectorId, defaultCountryId]);

  const governorates = useMemo(
    () =>
      refs.regions.filter(
        (r) => r.countryId === defaultCountryId && r.level === 'governorate',
      ),
    [refs.regions, defaultCountryId],
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const controller = new AbortController();
    setParseController(controller);
    setParseProgress(0);
    setBusy(true);
    try {
      const data = await parseSpreadsheetFile(file, controller.signal, setParseProgress);
      setParsed(data);
      setMapping(suggestColumnMapping(data.headers));
      setStep(2);
    } catch (err) {
      if (!controller.signal.aborted) showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
      setParseController(null);
    }
  };

  const handleGoogleSheetFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetUrl.trim()) return;
    const controller = new AbortController();
    setParseController(controller);
    setParseProgress(0);
    setBusy(true);
    try {
      const idToken = await user?.getIdToken();
      if (!idToken) throw new Error(t('common.error'));
      const data = await fetchPublicGoogleSheet(sheetUrl.trim(), idToken, controller.signal, setParseProgress);
      setParsed(data);
      setMapping(suggestColumnMapping(data.headers));
      setStep(2);
    } catch (err) {
      if (!controller.signal.aborted) showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
      setParseController(null);
    }
  };

  const handleSwitchSheet = async (sheetName: string) => {
    if (!parsed || busy) return;
    const controller = new AbortController();
    setParseController(controller);
    setParseProgress(0);
    setBusy(true);
    try {
      const next = await switchWorkbookSheet(parsed, sheetName, controller.signal, setParseProgress);
      setParsed(next);
      setMapping(suggestColumnMapping(next.headers));
    } catch (err) {
      if (!controller.signal.aborted) showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
      setParseController(null);
    }
  };

  const handlePasteParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedText.trim()) return;
    const controller = new AbortController();
    setParseController(controller);
    setParseProgress(0);
    setBusy(true);
    try {
      const data = await parsePastedTableText(pastedText, 'Pasted Table Data', controller.signal, setParseProgress);
      setParsed(data);
      setMapping(suggestColumnMapping(data.headers));
      setStep(2);
    } catch (err) {
      if (!controller.signal.aborted) showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
      setParseController(null);
    }
  };

  // One loader for every lead batch the app ships with: the rows are the same shape, and each
  // batch decides the sector on every switch (see LEAD_PRESET_SECTORS).
  const loadLeadPreset = async (tsv: string, label: string, sectorCode: LeadPresetSector) => {
    const controller = new AbortController();
    setParseController(controller);
    setParseProgress(0);
    setBusy(true);
    try {
      const data = await parsePastedTableText(tsv, label, controller.signal, setParseProgress);
      setParsed(data);
      setMapping(suggestColumnMapping(data.headers));
      // Applied on every switch: the batch's own sector wins over whatever the last preset left
      // selected, and a batch without one clears it instead of importing its rows under the old
      // sector.
      sectorChosen.current = true;
      setDefaultSectorId(presetSectorId(refs.sectors, sectorCode));
      const egyptCountry = refs.countries.find((c) => c.code === 'EG' || c.id === 'ctr_eg');
      if (egyptCountry) setDefaultCountryId(egyptCountry.id);
      setDefaultRegionId('');
      setStep(2);
    } catch (err) {
      if (!controller.signal.aborted) showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
      setParseController(null);
    }
  };

  const handleLoadCairoPreset = () =>
    loadLeadPreset(CAIRO_HOSPITALITY_LEADS_TSV, 'Cairo & Giza Hotels Lead List (78)', LEAD_PRESET_SECTORS.cairoHospitality);
  const handleLoadCairoVenuesPreset = () =>
    loadLeadPreset(CAIRO_VENUES_LEADS_TSV, `Cairo Venues Lead List (${CAIRO_VENUES_LEAD_COUNT})`, LEAD_PRESET_SECTORS.cairoVenues);
  const handleLoadGharbiaHospitalityPreset = () =>
    loadLeadPreset(GHARBIA_HOSPITALITY_LEADS_TSV, `Gharbia Hospitality Lead List (${GHARBIA_HOSPITALITY_LEAD_COUNT})`, LEAD_PRESET_SECTORS.gharbiaHospitality);
  const handleLoadGharbiaVenuesPreset = () =>
    loadLeadPreset(GHARBIA_VENUES_LEADS_TSV, `Gharbia Venues Lead List (${GHARBIA_VENUES_LEAD_COUNT})`, LEAD_PRESET_SECTORS.gharbiaVenues);
  const handleLoadBeheiraTravelPreset = () =>
    loadLeadPreset(
      BEHEIRA_TRAVEL_LEADS_TSV,
      `Beheira Travel Lead List (${BEHEIRA_TRAVEL_LEAD_COUNT})`,
      LEAD_PRESET_SECTORS.beheiraTravel,
    );
  const handleLoadGharbiaTravelPreset = () =>
    loadLeadPreset(GHARBIA_TRAVEL_LEADS_TSV, `Gharbia Travel Lead List (${GHARBIA_TRAVEL_LEAD_COUNT})`, LEAD_PRESET_SECTORS.gharbiaTravel);
  const handleLoadMenoufiaHospitalityPreset = () =>
    loadLeadPreset(
      MENOUFIA_HOSPITALITY_LEADS_TSV,
      `Menoufia Hospitality Lead List (${MENOUFIA_HOSPITALITY_LEAD_COUNT})`,
      LEAD_PRESET_SECTORS.menoufiaHospitality,
    );
  const handleLoadMenoufiaTravelPreset = () =>
    loadLeadPreset(
      MENOUFIA_TRAVEL_LEADS_TSV,
      `Menoufia Travel Lead List (${MENOUFIA_TRAVEL_LEAD_COUNT})`,
      LEAD_PRESET_SECTORS.menoufiaTravel,
    );
  const handleLoadMenoufiaVenuesPreset = () =>
    loadLeadPreset(
      MENOUFIA_VENUES_LEADS_TSV,
      `Menoufia Venues Lead List (${MENOUFIA_VENUES_LEAD_COUNT})`,
      LEAD_PRESET_SECTORS.menoufiaVenues,
    );
  const handleLoadMenoufiaRealEstatePreset = () =>
    loadLeadPreset(
      MENOUFIA_REAL_ESTATE_LEADS_TSV,
      `Menoufia Real Estate Lead List (${MENOUFIA_REAL_ESTATE_LEAD_COUNT} rows, ${MENOUFIA_REAL_ESTATE_COVERAGE_CELLS} coverage cells)`,
      LEAD_PRESET_SECTORS.menoufiaRealEstate,
    );
  const handleLoadGharbiaRealEstatePreset = () =>
    loadLeadPreset(
      GHARBIA_REAL_ESTATE_LEADS_TSV,
      `Gharbia Real Estate Lead List (${GHARBIA_REAL_ESTATE_LEAD_COUNT} rows, ${GHARBIA_REAL_ESTATE_COVERAGE_CELLS} coverage cells)`,
      LEAD_PRESET_SECTORS.gharbiaRealEstate,
    );

  const handleExportGharbiaOpportunityReport = () => {
    const rows = GHARBIA_CLIENT_OPPORTUNITY_PROFILES.map((profile) => ({
      'المنشأة': sanitizeSpreadsheetCell(profile.clientName),
      'القطاع': profile.sector,
      'النشاط / النيش': sanitizeSpreadsheetCell(profile.niche),
      'المنطقة': sanitizeSpreadsheetCell(profile.locality),
      'حالة التوثيق': profile.verificationStatus,
      'المصادر والمنصات': sanitizeSpreadsheetCell(profile.sourceReferences.map((source) => source.platform).join(' | ')),
      'ملاحظة المصدر الأصلية': sanitizeSpreadsheetCell(profile.sourceNotes),
      'الخدمات الظاهرة في الأدلة': sanitizeSpreadsheetCell(profile.observedServices.join(' | ')),
      'الأصول الرقمية المرصودة': sanitizeSpreadsheetCell(profile.observedDigitalAssets.join(' | ')),
      'أبرز فجوة قابلة للمتابعة': sanitizeSpreadsheetCell(profile.primaryEvidenceGap ?? 'لا توجد فجوة مسجلة'),
      'الأنظمة التي تحتاج اكتشاف': sanitizeSpreadsheetCell(profile.systemsToDiscover.map((item) => `${item.system}: ${item.reason}`).join(' | ')),
      'روابط صفحات المصادر': sanitizeSpreadsheetCell(profile.sourceReferences.map((source) => source.url ? `${source.platform}: ${source.url} [${source.scope}]` : `${source.platform}: الرابط المباشر غير محفوظ`).join(' | ')),
      'تاريخ التحقق من المصدر': sanitizeSpreadsheetCell(profile.sourceReferences.map((source) => `${source.platform}: ${source.checkedAt ?? 'غير مسجل'}`).join(' | ')),
      'المنصات غير المرصودة': sanitizeSpreadsheetCell(profile.missingSourcePlatforms.join(' | ')),
      'الفجوات': sanitizeSpreadsheetCell(profile.evidenceGaps.join(' | ')),
      'الخدمات المقترحة': sanitizeSpreadsheetCell(profile.opportunities.map((item) => `${item.titleAr}: ${item.rationaleAr}`).join(' | ')),
      'الأولوية والثقة': sanitizeSpreadsheetCell(profile.opportunities.map((item) => `${item.code}=${item.priority}/${item.confidence}`).join(' | ')),
    }));
    exportRowsToCsv(rows, 'gharbia-client-opportunity-report.csv');
  };

  const handleRunDuplicateCheck = async () => {
    if (!user || !parsed) return;
    // A preset with no sector of its own clears the sector, and a company without one fails
    // validation, so the choice is asked for here instead of failing row by row later.
    if (!defaultSectorId) {
      showToast(locale === 'ar' ? 'اختر القطاع قبل فحص التكرار' : 'Choose a sector before the duplicate check', 'error');
      return;
    }
    const controller = new AbortController();
    setAnalysisController(controller);
    setAnalysisProgress(0);
    setBusy(true);
    try {
      const results = await analyzeImportRows(
        user.uid,
        parsed.rows,
        mapping,
        { sectorId: defaultSectorId, countryId: defaultCountryId },
        refs,
        controller.signal,
        (processed, total) => setAnalysisProgress(total > 0 ? processed / total : 1),
      );
      setAnalyzed(results);
      setAnalyzedPage(1);
      setStep(4);
    } catch (err) {
      if (!controller.signal.aborted) showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
      setAnalysisController(null);
    }
  };

  const handleExecuteImport = async () => {
    if (!user || !parsed) return;
    const controller = new AbortController();
    setImportController(controller);
    setBusy(true);
    setProgress({ done: 0, total: analyzed.length });
    setImportError(null);
    setLastBatch(null);
    setStep(5);
    try {
      const batch = await executeImportBatch(
        user.uid,
        user.email || user.uid,
        {
          sourceType: parsed.sourceType,
          fileName: parsed.fileName,
          fileHash: parsed.fileHash,
          sheetName: parsed.activeSheet,
          defaultSectorId,
          defaultCountryId,
          defaultRegionId: defaultRegionId || null,
        },
        analyzed,
        refs,
        (done, total) => setProgress({ done, total }),
        controller.signal,
      );
      setLastBatch(batch);
      onDataChanged();
      await loadMeta();
      showToast(batch.status === 'cancelled'
        ? (locale === 'ar' ? 'تم إيقاف الاستيراد بعد إكمال الدفعة الحالية' : 'Import cancelled after the current chunk')
        : (locale === 'ar' ? 'اكتمل الاستيراد بنجاح' : 'Import completed'));
    } catch (err) {
      setImportError(importErrorText(err, locale));
      onDataChanged();
      await loadMeta();
    } finally {
      setBusy(false);
      setImportController(null);
    }
  };

  const handleSaveTemplate = async () => {
    if (!user || !tplName.trim()) return;
    setBusy(true);
    try {
      await saveMappingTemplate(user.uid, tplName.trim(), mapping);
      setTemplates(await listMappingTemplates(user.uid));
      setTplName('');
      setSaveTplOpen(false);
      showToast(locale === 'ar' ? 'تم حفظ القالب' : 'Template saved');
    } catch (err) {
      showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const startNewImport = () => {
    setStep(1);
    setParsed(null);
    setAnalyzed([]);
    setLastBatch(null);
    setImportError(null);
  };

  const handleCancelImport = () => importController?.abort();
  const handleCancelParsing = () => parseController?.abort();
  const handleCancelAnalysis = () => analysisController?.abort();

  const handleDownloadErrorReport = () => {
    const issueRows = analyzed
      .filter((r) => r.errors.length > 0 || r.warnings.length > 0)
      .map((r) => ({
        Row: r.rowIndex,
        Company: sanitizeSpreadsheetCell(r.companyName),
        Category: copy.category[r.category],
        Errors: sanitizeSpreadsheetCell(r.errors.map((text) => importIssueText(text, locale)).join(' | ')),
        Warnings: sanitizeSpreadsheetCell(r.warnings.map((text) => importIssueText(text, locale)).join(' | ')),
      }));
    exportRowsToCsv(issueRows, 'aqarcode_import_issues.csv');
  };

  const handleUndoConfirm = async () => {
    if (!user || !undoTarget) return;
    setBusy(true);
    try {
      const res = await undoImportBatch(user.uid, user.email || user.uid, undoTarget);
      const partial = res.skippedModified > 0;
      showToast(
        locale === 'ar'
          ? partial
            ? `تراجع جزئي: أرشفة ${res.softDeleted} واستعادة ${res.restored}؛ تعذر استعادة ${res.skippedModified} بسبب تعديلات لاحقة`
            : `تم التراجع: أرشفة ${res.softDeleted} واستعادة ${res.restored}`
          : partial
            ? `Partially undone: archived ${res.softDeleted}, restored ${res.restored}; ${res.skippedModified} modified rows were left for review`
            : `Undone: archived ${res.softDeleted}, restored ${res.restored}`,
      );
      setUndoTarget(null);
      onDataChanged();
      await loadMeta();
    } catch (err) {
      showToast(importErrorText(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const analyzedPageSize = 100;
  const analyzedPageCount = Math.max(1, Math.ceil(analyzed.length / analyzedPageSize));
  const pagedAnalyzed = useMemo(() => {
    const start = (analyzedPage - 1) * analyzedPageSize;
    return analyzed.slice(start, start + analyzedPageSize);
  }, [analyzed, analyzedPage]);

  const counts = useMemo(() => {
    return {
      newCount: analyzed.filter((r) => r.category === 'new').length,
      dupCount: analyzed.filter((r) => r.category === 'duplicate').length,
      invalidCount: analyzed.filter((r) => r.category === 'invalid').length,
    };
  }, [analyzed]);

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('imports.title')}
        subtitle={t('imports.subtitle')}
      />

      {analysisController && busy && (
        <div className="flex flex-wrap items-center gap-[var(--space-3)] crm-card px-[var(--space-3)] py-[var(--space-2)]"
          data-surface="secondary">
          <div className="min-w-0 flex-1">
            <div className="mb-[var(--space-1)] flex items-center justify-between gap-[var(--space-2)] text-xs text-[var(--muted-foreground)]">
              <span>{locale === 'ar' ? 'تحليل التكرارات' : 'Analyzing duplicates'}</span>
              <span className="font-mono-tech tabular-nums">{Math.round(analysisProgress * 100)}%</span>
            </div>
            <div role="progressbar" aria-label={locale === 'ar' ? 'تقدم تحليل التكرارات' : 'Duplicate analysis progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(analysisProgress * 100)} className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
              <div className="crm-progress-fill h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ '--meter-value': `${Math.round(analysisProgress * 100)}%` } as React.CSSProperties} />
            </div>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={handleCancelAnalysis}>
            {t('common.cancel')}
          </Button>
        </div>
      )}

      {parseController && busy && (
        <div className="flex flex-wrap items-center gap-[var(--space-3)] crm-card px-[var(--space-3)] py-[var(--space-2)]"
          data-surface="secondary">
          <div className="min-w-0 flex-1">
            <div className="mb-[var(--space-1)] flex items-center justify-between gap-[var(--space-2)] text-xs text-[var(--muted-foreground)]">
              <span>{t('common.loading')}</span>
              <span className="font-mono-tech tabular-nums">{Math.round(parseProgress * 100)}%</span>
            </div>
            <div
              role="progressbar"
              aria-label={t('common.loading')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(parseProgress * 100)}
              className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]"
            >
              <div className="crm-progress-fill h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ '--meter-value': `${Math.round(parseProgress * 100)}%` } as React.CSSProperties} />
            </div>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={handleCancelParsing}>
            {t('common.cancel')}
          </Button>
        </div>
      )}

      <StepList
        label={t('imports.title')}
        current={step}
        steps={([1, 2, 3, 4, 5] as const).map((num) => t(`imports.step${num}`).replace(/^\d+\.\s*/, ''))}
      />

      {/* Step 1: Source */}
      {step === 1 && (
        <div className="space-y-[var(--space-4)]">
          <div className="crm-grid-2">
            <Card className="crm-panel">
              <div className="flex items-center gap-[var(--space-2)] text-sm font-semibold">
                <Upload className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.uploadFile')}</span>
              </div>
              <FilePicker
                accept=".xlsx,.xls,.csv"
                disabled={busy}
                title={
                  locale === 'ar'
                    ? 'اختر ملف .xlsx أو .xls أو .csv'
                    : 'Select .xlsx, .xls, or .csv file'
                }
                hint={locale === 'ar' ? 'أو أفلت الملف هنا' : 'or drop the file here'}
                icon={<FileSpreadsheet className="w-7 h-7" />}
                onFile={(file) => {
                  const event = { target: { files: [file] } } as unknown as React.ChangeEvent<HTMLInputElement>;
                  void handleFileUpload(event);
                }}
              />
            </Card>

            <Card className="crm-panel">
              <div className="flex items-center gap-[var(--space-2)] text-sm font-semibold">
                <Link2 className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.googleSheetsUrl')}</span>
              </div>
              <Form onSubmit={(e) => void handleGoogleSheetFetch(e)} className="grid gap-[var(--space-3)]">
                <FormField label={locale === 'ar' ? 'رابط الجدول' : 'Spreadsheet URL'}>
                  <Input
                    dir="ltr"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    required
                  />
                </FormField>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {locale === 'ar'
                    ? 'يعمل مع أي جدول Google Sheets عام (Anyone with the link can view) بدون الحاجة لربط OAuth.'
                    : 'Works with any public Google Sheets link ("Anyone with the link can view") without OAuth.'}
                </p>
                <Button size="sm" type="submit" loading={busy} className="justify-self-start">
                  {t('imports.fetchSheet')}
                </Button>
              </Form>
            </Card>
          </div>

          <Card className="crm-panel">
            <div className="crm-page-header items-center">
              <div className="flex items-center gap-[var(--space-2)] text-sm font-semibold">
                <ClipboardPaste className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.pasteTable')}</span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadCairoPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.loadCairoPreset')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadCairoVenuesPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.loadCairoVenuesPreset')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleExportGharbiaOpportunityReport}
              >
                <Download className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تصدير تقرير فرص عملاء الغربية' : 'Export Gharbia client opportunity report'}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadGharbiaHospitalityPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.loadGharbiaHospitalityPreset')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadGharbiaVenuesPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.loadGharbiaVenuesPreset')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadGharbiaRealEstatePreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{t('imports.loadGharbiaRealEstatePreset')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadGharbiaTravelPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تحميل قائمة مكاتب السفر — الغربية' : 'Load Gharbia travel agencies'}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadBeheiraTravelPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تحميل قائمة مكاتب السفر — البحيرة' : 'Load Beheira travel agencies'}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadMenoufiaHospitalityPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تحميل قائمة فنادق المنوفية' : 'Load Menoufia hotels'}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadMenoufiaTravelPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تحميل قائمة مكاتب السفر — المنوفية' : 'Load Menoufia travel agencies'}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadMenoufiaRealEstatePreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تحميل قائمة عقارات المنوفية' : 'Load Menoufia real estate'}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void handleLoadMenoufiaVenuesPreset()}
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-text)]" />
                <span>{locale === 'ar' ? 'تحميل قائمة قاعات المنوفية' : 'Load Menoufia venues'}</span>
              </Button>
            </div>
            <Form onSubmit={(e) => void handlePasteParse(e)} className="crm-form-rows">
              <Textarea
                rows={6}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={t('imports.pastePlaceholder')}
                aria-label={t('imports.pastePlaceholder')}
                className="font-mono-tech text-xs"
              />
              <div className="flex justify-end">
                <Button size="sm" type="submit" loading={busy} disabled={!pastedText.trim()}>
                  {t('imports.parsePasted')}
                </Button>
              </div>
            </Form>
          </Card>
        </div>
      )}

      {/* Step 2: Sheet Selection & 20-Row Preview */}
      {step === 2 && parsed && (
        <Card className="crm-panel">
          <div className="crm-page-header items-center">
            <div>
              <CardTitle>
                {parsed.fileName} · {formatNumber(parsed.rows.length)} {locale === 'ar' ? 'صف' : 'rows'}
              </CardTitle>
              <p className="text-xs text-[var(--muted-foreground)]">{t('imports.previewRows')}</p>
            </div>

            <div className="flex items-center gap-[var(--space-2)]">
              {parsed.sheetNames.length > 1 && (
                <Select
                  className="w-48"
                  aria-label={t('imports.selectSheet')}
                  value={parsed.activeSheet}
                  onChange={(e) => void handleSwitchSheet(e.target.value)}
                  disabled={busy}
                >
                  {parsed.sheetNames.map((sn) => (
                    <option key={sn} value={sn}>
                      {sn}
                    </option>
                  ))}
                </Select>
              )}
              <Button variant="secondary" size="sm" onClick={() => setStep(1)}>
                {t('common.back')}
              </Button>
              <Button size="sm" onClick={() => setStep(3)}>
                {t('common.next')}
              </Button>
            </div>
          </div>

          <Table className="crm-cell-pad text-start text-xs" scroll="compact">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[var(--muted-foreground)]">
                  {parsed.headers.map((h) => (
                    <th scope="col" key={h} className="text-start font-medium whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {parsed.rows.slice(0, 20).map((row, idx) => (
                  <tr key={idx}>
                    {parsed.headers.map((h) => (
                      <td key={h} className="max-w-[var(--control-min-width)] truncate">
                        {row[h] || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
          </Table>
        </Card>
      )}

      {/* Step 3: Column Mapping + Templates + Defaults */}
      {step === 3 && parsed && (
        <div className="space-y-[var(--space-4)]">
          <Card className="crm-panel">
            <div className="crm-page-header items-center">
              <CardTitle>{t('imports.step3')}</CardTitle>
              <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                {templates.length > 0 && (
                  <Select
                    className="w-44"
                    value=""
                    onChange={(e) => {
                      const tpl = templates.find((item) => item.id === e.target.value);
                      if (tpl) {
                        setMapping((prev) => ({
                          ...prev,
                          ...(tpl.mapping as Record<string, CrmImportField>),
                        }));
                      }
                    }}
                  >
                    <option value="">{t('imports.loadTemplate')}</option>
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </Select>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMapping(suggestColumnMapping(parsed.headers))}
                >
                  {t('imports.autoMap')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setSaveTplOpen(true)}>
                  {t('imports.saveTemplate')}
                </Button>
              </div>
            </div>

            <div className="crm-grid-3">
              {parsed.headers.map((header) => (
                <FormField key={header} label={header}>
                  <Select
                    value={mapping[header] ?? 'ignore'}
                    onChange={(e) =>
                      setMapping({ ...mapping, [header]: e.target.value as CrmImportField })
                    }
                  >
                    {CRM_FIELD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {locale === 'ar' ? opt.labelAr : opt.labelEn}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ))}
            </div>
          </Card>

          <Card className="crm-panel">
            <h3 className="text-sm font-semibold">{t('imports.defaults')}</h3>
            <div className="crm-grid-3">
              <FormField label={t('companies.sector')} required>
                <Select
                  value={defaultSectorId}
                  onChange={(e) => {
                    sectorChosen.current = true;
                    setDefaultSectorId(e.target.value);
                  }}
                >
                  <option value="">{locale === 'ar' ? 'بدون قطاع' : 'No sector'}</option>
                  {refs.sectors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {locale === 'ar' ? s.nameAr : s.nameEn}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label={t('companies.country')} required>
                <Select
                  value={defaultCountryId}
                  onChange={(e) => {
                    setDefaultCountryId(e.target.value);
                    setDefaultRegionId('');
                  }}
                >
                  {refs.countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {locale === 'ar' ? c.nameAr : c.nameEn}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label={t('companies.governorate')}>
                <Select
                  value={defaultRegionId}
                  onChange={(e) => setDefaultRegionId(e.target.value)}
                >
                  <option value="">{t('common.none')}</option>
                  {governorates.map((g) => (
                    <option key={g.id} value={g.id}>
                      {locale === 'ar' ? g.nameAr : g.nameEn}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <div className="flex justify-end gap-[var(--space-2)] pt-[var(--space-2)]">
              <Button variant="secondary" size="sm" onClick={() => setStep(2)}>
                {t('common.back')}
              </Button>
              <Button size="sm" loading={busy} onClick={() => void handleRunDuplicateCheck()}>
                {t('imports.runDuplicateCheck')}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Step 4: Duplicate Resolution Preview */}
      {step === 4 && (
        <Card className="crm-panel">
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-4)]">
            <div className="flex flex-wrap items-center gap-[var(--space-4)] text-xs tabular-nums">
              <span className="text-[var(--accent-text)]">
                {t('imports.newRecords')}: {counts.newCount}
              </span>
              <span className="text-[var(--warning-text)]">
                {t('imports.duplicatesFound')}: {counts.dupCount}
              </span>
              <span className="text-[var(--error-text)]">
                {t('imports.invalidRows')}: {counts.invalidCount}
              </span>
            </div>

            <div className="flex items-center gap-[var(--space-2)]">
              <Button variant="secondary" size="sm" onClick={() => setStep(3)}>
                {t('common.back')}
              </Button>
              <Button size="sm" loading={busy} onClick={() => void handleExecuteImport()}>
                {t('imports.executeImport')}
              </Button>
            </div>
          </div>

          <Table className="crm-cell-pad text-start text-xs" scroll="compact">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--canvas)] text-[var(--muted-foreground)]">
                  <th scope="col" className="text-start">#</th>
                  <th scope="col" className="text-start">{locale === 'ar' ? 'الشركة' : 'Company'}</th>
                  <th scope="col" className="text-start">{t('companies.phone')}</th>
                  <th scope="col" className="text-start">{locale === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th scope="col" className="text-start">{t('imports.duplicateAction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pagedAnalyzed.map((row) => (
                  <tr key={row.rowIndex}>
                    <td className="font-mono-tech tabular-nums">{row.rowIndex}</td>
                    <td className="">
                      <div className="font-medium">{row.companyName || '—'}</div>
                      <div className="text-2xs text-[var(--muted-foreground)]">
                        {[
                          row.regionLabel,
                          row.propertyType,
                          t(`companies.websiteStatuses.${row.websiteStatus}`),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      {row.matchedCompanyName && (
                        <div className="text-2xs text-[var(--warning-text)]">
                          ↔ {row.matchedCompanyName.replace('(in same file)', `(${copy.sameFile})`)}
                        </div>
                      )}
                      {row.warnings.map((w, idx) => (
                        <div key={idx} className="text-2xs text-[var(--warning-text)] flex items-center gap-[var(--space-1)]">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{importIssueText(w, locale)}</span>
                        </div>
                      ))}
                      {row.errors.map((err, idx) => (
                        <div key={idx} className="text-2xs text-[var(--error-text)]">
                          {importIssueText(err, locale)}
                        </div>
                      ))}
                    </td>
                    <td className="tabular-nums">
                      <div>
                        <bdi dir="ltr" className="font-mono-tech">{row.phoneE164 || row.phoneRaw || '—'}</bdi>
                      </div>
                      {row.mobileE164 && row.mobileE164 !== row.phoneE164 && (
                        <div className="text-2xs text-[var(--accent-text)]">
                          <bdi dir="ltr">WA: {row.mobileE164}</bdi>
                        </div>
                      )}
                    </td>
                    <td className="">
                      <StatusText
                        tone={
                          row.category === 'new'
                            ? 'success'
                            : row.category === 'duplicate'
                              ? 'warning'
                              : 'error'
                        }
                      >
                        {copy.category[row.category]}
                      </StatusText>
                    </td>
                    <td className="">
                      {row.category === 'duplicate' ? (
                        <Select
                          className="h-8 w-44 text-xs"
                          aria-label={`${t('imports.duplicateAction')} · ${row.companyName}`}
                          value={row.resolution}
                          onChange={(e) => {
                            const val = e.target.value as DuplicateResolution;
                            setAnalyzed((prev) =>
                              prev.map((item) =>
                                item.rowIndex === row.rowIndex
                                  ? { ...item, resolution: val }
                                  : item,
                              ),
                            );
                          }}
                        >
                          <option value="skip">{t('imports.actions.skip')}</option>
                          {row.matchedCompanyId && (
                            <option value="update">{t('imports.actions.update')}</option>
                          )}
                          <option value="insert_new">{t('imports.actions.insert_new')}</option>
                        </Select>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">{t(`imports.actions.${row.resolution}`)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] text-xs text-[var(--muted-foreground)]">
            <span className="font-mono-tech tabular-nums">
              {analyzed.length === 0 ? 0 : (analyzedPage - 1) * analyzedPageSize + 1}
              {'–'}
              {Math.min(analyzedPage * analyzedPageSize, analyzed.length)}
              {' / '}
              {analyzed.length}
            </span>
            <div className="flex items-center gap-[var(--space-2)]">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={analyzedPage <= 1}
                onClick={() => setAnalyzedPage((page) => Math.max(1, page - 1))}
              >
                {t('common.previous')}
              </Button>
              <span className="font-mono-tech tabular-nums">{analyzedPage} / {analyzedPageCount}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={analyzedPage >= analyzedPageCount}
                onClick={() => setAnalyzedPage((page) => Math.min(analyzedPageCount, page + 1))}
              >
                {t('common.next')}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Step 5: Execution & Completion Report */}
      {step === 5 && (
        <Card className="crm-panel">
          {busy ? (
            <div className="space-y-[var(--space-3)]">
              <div className="crm-page-header items-center">
                <div className="text-sm font-medium">{t('imports.importing')}</div>
                <Button variant="secondary" size="sm" onClick={handleCancelImport}>
                  {locale === 'ar' ? 'إيقاف الاستيراد' : 'Cancel import'}
                </Button>
              </div>
              <div className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                {progress.done} / {progress.total}
              </div>
              <div
                role="progressbar"
                aria-label={locale === 'ar' ? 'تقدم الاستيراد' : 'Import progress'}
                aria-valuemin={0}
                aria-valuemax={Math.max(progress.total, 1)}
                aria-valuenow={progress.done}
                className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"
              >
                <div
                  className="crm-progress-fill h-full rounded-full bg-[var(--accent)] transition-[width]"
                  style={{ '--meter-value': `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%` } as React.CSSProperties}
                />
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {locale === 'ar'
                  ? 'سيتم الإيقاف بأمان بعد انتهاء الدفعة الحالية (حتى 100 سجل).'
                  : 'Cancellation is applied safely after the current chunk (up to 100 rows).'}
              </p>
            </div>
          ) : lastBatch ? (
            <div className="space-y-[var(--space-4)]">
              <div className="crm-page-header items-center">
                <h2 className="text-base font-semibold text-[var(--accent-text)]">
                  {lastBatch.fileName} · {t(`imports.statuses.${lastBatch.status}`)}
                </h2>
                <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                  <Button variant="secondary" size="sm" onClick={handleDownloadErrorReport}>
                    <Download className="w-4 h-4" />
                    <span>{t('imports.downloadErrors')}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={startNewImport}
                  >
                    {copy.newImport}
                  </Button>
                </div>
              </div>

              <div className="text-xs crm-grid-4">
                <div className="crm-inset" data-surface="canvas">
                  <div className="text-[var(--muted-foreground)]">{t('imports.newRecords')}</div>
                  <div className="mt-[var(--space-1)] text-lg font-mono-tech tabular-nums text-[var(--accent-text)]">
                    {lastBatch.createdCount}
                  </div>
                </div>
                <div className="crm-inset" data-surface="canvas">
                  <div className="text-[var(--muted-foreground)]">{t('imports.actions.update')}</div>
                  <div className="mt-[var(--space-1)] text-lg font-mono-tech tabular-nums">
                    {lastBatch.updatedCount}
                  </div>
                </div>
                <div className="crm-inset" data-surface="canvas">
                  <div className="text-[var(--muted-foreground)]">{t('imports.actions.skip')}</div>
                  <div className="mt-[var(--space-1)] text-lg font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {lastBatch.skippedCount}
                  </div>
                </div>
                <div className="crm-inset" data-surface="canvas">
                  <div className="text-[var(--muted-foreground)]">{t('imports.invalidRows')}</div>
                  <div className="mt-[var(--space-1)] text-lg font-mono-tech tabular-nums text-[var(--error-text)]">
                    {lastBatch.errorCount}
                  </div>
                </div>
              </div>
            </div>
          ) : importError ? (
            <div role="alert" className="space-y-[var(--space-3)]">
              <h2 className="text-base font-semibold text-[var(--error-text)]">{copy.failedTitle}</h2>
              <p className="text-sm">{importError}</p>
              <p className="text-xs text-[var(--muted-foreground)]">{copy.failedBody}</p>
              <Button variant="secondary" size="sm" onClick={startNewImport}>
                {copy.newImport}
              </Button>
            </div>
          ) : null}
        </Card>
      )}

      {/* Import Batch History & Safe Undo */}
      <Card className="crm-panel">
        <CardTitle>
          {t('imports.historyTitle')}
        </CardTitle>
        {loadingHistory ? (
          <LoadingState rows={3} />
        ) : historyFailed ? (
          <div role="alert" className="flex flex-wrap items-center gap-[var(--space-3)] text-xs">
            <span className="text-[var(--error-text)]">{copy.historyFailed}</span>
            <Button variant="secondary" size="sm" onClick={() => void loadMeta()}>
              {copy.retry}
            </Button>
          </div>
        ) : history.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {history.map((batch) => (
              <div
                key={batch.id}
                className="py-[var(--space-3)] flex flex-wrap items-center justify-between gap-[var(--space-3)] text-xs"
              >
                <div className="space-y-[calc(var(--space-1)/2)]">
                  <div className="font-medium text-[var(--foreground)]">
                    {batch.fileName} · {batch.sourceType}
                  </div>
                  <div className="tabular-nums text-[var(--muted-foreground)]">
                    +{batch.createdCount} / ~{batch.updatedCount} / {copy.skipped} {batch.skippedCount} / {copy.errors}{' '}
                    {batch.errorCount} · {formatDateTime(batch.createdAt, locale, timezone)}
                  </div>
                </div>
                <div className="flex items-center gap-[var(--space-3)]">
                  <StatusText
                    tone={
                      batch.status === 'completed'
                        ? 'success'
                        : batch.status === 'undone'
                          ? 'warning'
                          : batch.status === 'failed'
                            ? 'error'
                            : 'neutral'
                    }
                  >
                    {t(`imports.statuses.${batch.status}`)}
                  </StatusText>
                  {canUndoBatch(batch) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setUndoTarget(batch)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('imports.undoLatest')}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Dialog
        open={saveTplOpen}
        onClose={() => setSaveTplOpen(false)}
        title={t('imports.saveTemplate')}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-[var(--space-4)]">
          <FormField label={t('imports.templateName')} required>
            <Input value={tplName} onChange={(e) => setTplName(e.target.value)} autoFocus />
          </FormField>
          <div className="flex justify-end gap-[var(--space-2)]">
            <Button variant="secondary" size="sm" onClick={() => setSaveTplOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              loading={busy}
              onClick={() => void handleSaveTemplate()}
            >
              {t('common.save')}
            </Button>
          </div>
        </div>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(undoTarget)}
        onClose={() => setUndoTarget(null)}
        onConfirm={() => void handleUndoConfirm()}
        title={t('imports.undoLatest')}
        description={t('imports.confirmUndo')}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        loading={busy}
      />
    </div>
  );
}
