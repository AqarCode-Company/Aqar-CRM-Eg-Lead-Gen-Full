import { useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import {
  analyzeCompetitorRows,
  suggestCompetitorColumnMapping,
  type AnalyzeResult,
  type CompetitorImportField,
} from '../../lib/competitorImport';
import {
  fetchPublicGoogleSheet,
  parsePastedTableText,
  parseSpreadsheetFile,
  switchWorkbookSheet,
  type ParsedSpreadsheetData,
} from '../../services/importService';
import {
  commitCompetitorImport,
  findCompetitorMappingTemplate,
  saveCompetitorMappingTemplate,
  type CompetitorImportSummary,
} from '../../services/competitorImportService';
import { useToast } from '../../components/feedback/ToastContext';
import { Table } from '../../components/ui/Controls';
import {
  Button,
  Card,
  LabelledCheckbox,
  EmptyState,
  FileInput,
  FormField,
  Input,
  Select,
  Textarea,
} from '../../components/ui/Primitives';

const FIELDS: CompetitorImportField[] = [
  'ignore',
  'name',
  'type',
  'city',
  'priceRaw',
  'pricingModel',
  'deliveryTime',
  'included',
  'onlinePayment',
  'customer',
  'strength',
  'weakness',
  'sourceUrl',
  'notes',
];

/**
 * The competitor import centre.
 *
 * It reuses the CRM's own sheet reader and the competitor analyser, so the mapping is the same one
 * the tests cover. Nothing is written until the analysis has been shown and the import is
 * confirmed, and duplicates are reported rather than merged.
 */
export function CompetitorImportView({ onImported }: { onImported: () => void }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { showToast } = useToast();
  const [url, setUrl] = useState('');
  const [paste, setPaste] = useState('');
  const [sheet, setSheet] = useState<ParsedSpreadsheetData | null>(null);
  const [mapping, setMapping] = useState<Record<string, CompetitorImportField>>({});
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [templateHit, setTemplateHit] = useState(false);
  const [sheetResults, setSheetResults] = useState<
    Array<{ sheet: string; analysis: AnalyzeResult; summary?: CompetitorImportSummary; error?: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applySheet = (next: ParsedSpreadsheetData) => {
    setSheet(next);
    setSelectedSheets([next.activeSheet]);
    setMapping(suggestCompetitorColumnMapping(next.headers));
    setSheetResults([]);
    setTemplateHit(false);
    if (!user) return;
    void findCompetitorMappingTemplate(user.uid, next.headers)
        .then((saved: Record<string, string> | null) => {
          if (!saved) return;
          setMapping(saved as Record<string, CompetitorImportField>);
          setTemplateHit(true);
        })
        .catch(() => {
          /* a missing template is not an error: the suggested mapping stands */
        });
  };

  const loadSheet = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      applySheet(await fetchPublicGoogleSheet(url.trim(), token));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('competitors.importFetchFailed'));
    } finally {
      setBusy(false);
    }
  };

  const loadPaste = async () => {
    setBusy(true);
    setError(null);
    try {
      applySheet(await parsePastedTableText(paste));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('competitors.importFetchFailed'));
    } finally {
      setBusy(false);
    }
  };

  const fieldLabel = (field: CompetitorImportField): string => {
    const keys: Record<CompetitorImportField, string> = {
      ignore: 'competitors.fieldIgnore',
      name: 'competitors.fieldName',
      type: 'competitors.fieldType',
      city: 'competitors.fieldCity',
      priceRaw: 'competitors.fieldPrice',
      pricingModel: 'competitors.fieldPricingModel',
      deliveryTime: 'competitors.fieldDeliveryTime',
      included: 'competitors.fieldIncluded',
      onlinePayment: 'competitors.fieldOnlinePayment',
      customer: 'competitors.fieldCustomer',
      strength: 'competitors.fieldStrength',
      weakness: 'competitors.fieldWeakness',
      sourceUrl: 'competitors.fieldSourceUrl',
      notes: 'competitors.fieldNotes',
    };
    return t(keys[field]);
  };

  const mappedName = useMemo(
    () => Object.values(mapping).includes('name'),
    [mapping],
  );

  const runAnalysis = async () => {
    if (!sheet || !user) return;
    setBusy(true);
    setError(null);
    try {
      const results: Array<{ sheet: string; analysis: AnalyzeResult }> = [];
      for (const name of selectedSheets) {
        const data = await switchWorkbookSheet(sheet, name);
        const saved = await findCompetitorMappingTemplate(user.uid, data.headers).catch(() => null);
        const sheetMapping = (saved as Record<string, CompetitorImportField> | null) ??
          suggestCompetitorColumnMapping(data.headers);
        results.push({ sheet: name, analysis: analyzeCompetitorRows(data.rows, sheetMapping) });
      }
      setSheetResults(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('competitors.importFetchFailed'));
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!user || sheetResults.length === 0) return;
    setBusy(true);
    setError(null);
    const next = [...sheetResults];
    for (let index = 0; index < next.length; index += 1) {
      const entry = next[index];
      if (entry.analysis.rows.length === 0) continue;
      try {
        const data = await switchWorkbookSheet(sheet as ParsedSpreadsheetData, entry.sheet);
        await saveCompetitorMappingTemplate(
          user.uid,
          data.headers,
          suggestCompetitorColumnMapping(data.headers) as unknown as Record<string, string>,
        ).catch(() => {
          /* saving the template is a convenience; a failure must not block the import */
        });
        const summary = await commitCompetitorImport(
          user.uid,
          entry.analysis.rows,
          user.email ?? user.uid,
          {
            source: {
              fileName: sheet?.fileName ?? 'competitors',
              fileHash: sheet?.fileHash ?? '',
              sheetName: entry.sheet,
              sourceType: sheet?.sourceType ?? 'file',
            },
          },
        );
        next[index] = { ...entry, summary };
      } catch (err) {
        // One sheet failing leaves the others alone.
        next[index] = { ...entry, error: formatAppError(err, 'ar') };
      }
      setSheetResults([...next]);
    }
    showToast(t('competitors.importDoneToast'), 'success');
    onImported();
    setBusy(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Card className="p-4">
        <h2 className="text-lg font-semibold tracking-tight">{t('competitors.importTitle')}</h2>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          {t('competitors.importSubtitle')}
        </p>

        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="space-y-2">
            <FormField label={t('competitors.importSheetUrl')}>
              <Input
                dir="ltr"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
              />
            </FormField>
            <Button variant="secondary" loading={busy} disabled={!url.trim()} onClick={loadSheet}>
              {t('competitors.importFetch')}
            </Button>
          </div>
          <div className="space-y-2">
            <FormField label={t('competitors.importFile')}>
              <FileInput
                accept=".xlsx,.xls,.csv"
                aria-label={t('competitors.importFile')}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  setError(null);
                  try {
                    applySheet(await parseSpreadsheetFile(file));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : t('competitors.importFetchFailed'));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </FormField>
            <FormField label={t('competitors.importPaste')}>
              <Textarea
                rows={3}
                value={paste}
                onChange={(event) => setPaste(event.target.value)}
                placeholder={t('competitors.importPasteHint')}
              />
            </FormField>
            <Button variant="outline" loading={busy} disabled={!paste.trim()} onClick={loadPaste}>
              {t('competitors.importUsePasted')}
            </Button>
          </div>
        </div>

        {error && <p className="mt-3 text-xs text-[var(--error)]">{error}</p>}
      </Card>

      {!sheet && (
        <EmptyState
          icon={FileSpreadsheet}
          title={t('competitors.importEmptyTitle')}
          description={t('competitors.importEmptyBody')}
        />
      )}

      {sheet && (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">{t('competitors.importMapping')}</h3>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  {sheet.fileName} · {sheet.rows.length} {t('competitors.importRows')}
                </p>
              </div>
              {sheet.sheetNames.length > 1 && (
                <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <legend className="text-xs text-[var(--muted-foreground)]">
                    {t('competitors.importSheetPick')}
                  </legend>
                  {sheet.sheetNames.map((name) => (
                    <LabelledCheckbox
                      key={name}
                      checked={selectedSheets.includes(name)}
                      onCheckedChange={(checked) =>
                        setSelectedSheets((current) =>
                          checked ? [...current, name] : current.filter((value) => value !== name),
                        )
                      }
                      label={name}
                    />
                  ))}
                </fieldset>
              )}
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sheet.headers.map((header) => (
                <label key={header} className="flex items-center gap-2 text-xs">
                  <span className="w-32 shrink-0 truncate text-[var(--muted-foreground)]" title={header}>
                    {header}
                  </span>
                  <Select
                    aria-label={header}
                    value={mapping[header] ?? 'ignore'}
                    onChange={(event) =>
                      setMapping((prev) => ({
                        ...prev,
                        [header]: event.target.value as CompetitorImportField,
                      }))
                    }
                    className="h-9 flex-1"
                  >
                    {FIELDS.map((field) => (
                      <option key={field} value={field}>
                        {fieldLabel(field)}
                      </option>
                    ))}
                  </Select>
                </label>
              ))}
            </div>

            <div className="mt-3 flex items-center gap-2">
              {/* Analysis runs per selected sheet, each with its own mapping. A sheet with no name
                  column therefore fails on its own instead of blocking the sheets that are fine. */}
              <Button onClick={runAnalysis} disabled={!sheet || busy}>
                {t('competitors.importAnalyse')}
              </Button>
              {!mappedName && (
                <span className="text-xs text-[var(--warning)]">{t('competitors.importNeedName')}</span>
              )}
            </div>
          </Card>

          {sheetResults.length > 0 && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">{t('competitors.importPreview')}</h3>
                <div className="flex flex-wrap gap-3 text-xs">
                  <span>
                    {t('competitors.importReady')}:{' '}
                    <strong>
                      {sheetResults.reduce((sum, entry) => sum + entry.analysis.rows.length, 0)}
                    </strong>
                  </span>
                  <span className="text-[var(--warning)]">
                    {t('competitors.importDuplicates')}:{' '}
                    <strong>
                      {sheetResults.reduce((sum, entry) => sum + entry.analysis.duplicates.length, 0)}
                    </strong>
                  </span>
                  <span className="text-[var(--error)]">
                    {t('competitors.importErrors')}:{' '}
                    <strong>
                      {sheetResults.reduce((sum, entry) => sum + entry.analysis.errors.length, 0)}
                    </strong>
                  </span>
                </div>
              </div>

              {sheetResults.map((entry) => (
                <div key={entry.sheet} className="mt-3 rounded-lg border border-[var(--border)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold">{entry.sheet}</h4>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {t('competitors.importReady')}: {entry.analysis.rows.length} ·{' '}
                      {t('competitors.importDuplicates')}: {entry.analysis.duplicates.length} ·{' '}
                      {t('competitors.importErrors')}: {entry.analysis.errors.length}
                    </span>
                  </div>
                  {entry.analysis.rows.length > 0 && (
                    <Table className="mt-2 text-xs">
                      <thead>
                        <tr className="text-[var(--muted-foreground)]">
                          <th scope="col" className="px-3 py-2 text-start font-medium">
                            {t('competitors.columnName')}
                          </th>
                          <th scope="col" className="px-3 py-2 text-start font-medium">
                            {t('competitors.fieldType')}
                          </th>
                          <th scope="col" className="px-3 py-2 text-start font-medium">
                            {t('competitors.fieldCity')}
                          </th>
                          <th scope="col" className="px-3 py-2 text-start font-medium">
                            {t('competitors.fieldPrice')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {entry.analysis.rows.slice(0, 25).map((row) => (
                          <tr key={`${entry.sheet}-${row.displayName}-${row.normalizedName}`}>
                            <td className="px-3 py-2 font-medium">{row.displayName}</td>
                            <td className="px-3 py-2 text-[var(--muted-foreground)]">
                              {row.competitorType}
                            </td>
                            <td className="px-3 py-2 text-[var(--muted-foreground)]">
                              {row.city ?? '—'}
                            </td>
                            <td className="px-3 py-2 text-[var(--muted-foreground)]">
                              {row.price?.rawText ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                  {entry.analysis.duplicates.length > 0 && (
                    <div className="mt-2 rounded-lg border border-[var(--warning)]/40 bg-[var(--surface-muted)] px-3 py-2 text-xs">
                      <p className="font-semibold text-[var(--warning)]">
                        {t('competitors.importDuplicateTitle')}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-[var(--muted-foreground)]">
                        {entry.analysis.duplicates.slice(0, 10).map((dup) => (
                          <li key={`${entry.sheet}-${dup.name}`}>
                            {dup.name} — {t('competitors.importDuplicateOf')} {dup.existing}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {entry.analysis.errors.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-[var(--error)]">
                      {entry.analysis.errors.slice(0, 10).map((row) => (
                        <li key={`${entry.sheet}-${row.row}-${row.code}`}>
                          {t('competitors.importRow')} {row.row}:{' '}
                          {row.code === 'missingName' ? t('competitors.importErrorMissingName') : row.code}
                        </li>
                      ))}
                    </ul>
                  )}
                  {entry.summary && (
                    <p className="mt-2 text-xs text-[var(--accent)]">
                      {t('competitors.importCreated')}: {entry.summary.created} ·{' '}
                      {t('competitors.importSkipped')}: {entry.summary.skipped}
                    </p>
                  )}
                  {entry.error && <p className="mt-2 text-xs text-[var(--error)]">{entry.error}</p>}
                </div>
              ))}

              <div className="mt-3 flex items-center gap-2">
                <Button
                  loading={busy}
                  disabled={sheetResults.every((entry) => entry.analysis.rows.length === 0)}
                  onClick={commit}
                >
                  {t('competitors.importCommit')}
                </Button>
                {templateHit && (
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {t('competitors.importTemplateUsed')}
                  </span>
                )}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
