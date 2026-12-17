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
  type CompetitorImportSummary,
} from '../../services/competitorImportService';
import { useToast } from '../../components/feedback/ToastContext';
import { Table } from '../../components/ui/Controls';
import {
  Button,
  Card,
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
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [summary, setSummary] = useState<CompetitorImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applySheet = (next: ParsedSpreadsheetData) => {
    setSheet(next);
    setMapping(suggestCompetitorColumnMapping(next.headers));
    setAnalysis(null);
    setSummary(null);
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

  const runAnalysis = () => {
    if (!sheet) return;
    setAnalysis(analyzeCompetitorRows(sheet.rows, mapping));
    setSummary(null);
  };

  const commit = async () => {
    if (!user || !analysis) return;
    setBusy(true);
    setError(null);
    try {
      const result = await commitCompetitorImport(
        user.uid,
        analysis.rows,
        user.email ?? user.uid,
        {
          source: {
            fileName: sheet?.fileName ?? 'competitors',
            fileHash: sheet?.fileHash ?? '',
            sheetName: sheet?.activeSheet ?? null,
            sourceType: sheet?.sourceType ?? 'file',
          },
          capabilityLabels: {
            onlinePayment:
              Object.entries(mapping).find(([, field]) => field === 'onlinePayment')?.[0] ?? '',
          },
        },
      );
      setSummary(result);
      showToast(t('competitors.importDoneToast'), 'success');
      onImported();
    } catch (err) {
      setError(formatAppError(err, 'ar'));
    } finally {
      setBusy(false);
    }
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
                <Select
                  aria-label={t('competitors.importSheetPick')}
                  value={sheet.activeSheet}
                  onChange={async (event) => {
                    const next = await switchWorkbookSheet(sheet, event.target.value);
                    applySheet(next);
                  }}
                  className="h-9 w-48"
                >
                  {sheet.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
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
              <Button onClick={runAnalysis} disabled={!mappedName}>
                {t('competitors.importAnalyse')}
              </Button>
              {!mappedName && (
                <span className="text-xs text-[var(--warning)]">{t('competitors.importNeedName')}</span>
              )}
            </div>
          </Card>

          {analysis && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">{t('competitors.importPreview')}</h3>
                <div className="flex flex-wrap gap-3 text-xs">
                  <span>
                    {t('competitors.importReady')}: <strong>{analysis.rows.length}</strong>
                  </span>
                  <span className="text-[var(--warning)]">
                    {t('competitors.importDuplicates')}: <strong>{analysis.duplicates.length}</strong>
                  </span>
                  <span className="text-[var(--error)]">
                    {t('competitors.importErrors')}: <strong>{analysis.errors.length}</strong>
                  </span>
                </div>
              </div>

              {analysis.rows.length > 0 && (
                <Table className="mt-3 text-xs">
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
                    {analysis.rows.slice(0, 50).map((row) => (
                      <tr key={`${row.displayName}-${row.normalizedName}`}>
                        <td className="px-3 py-2 font-medium">{row.displayName}</td>
                        <td className="px-3 py-2 text-[var(--muted-foreground)]">
                          {row.competitorType}
                        </td>
                        <td className="px-3 py-2 text-[var(--muted-foreground)]">{row.city ?? '—'}</td>
                        <td className="px-3 py-2 text-[var(--muted-foreground)]">
                          {row.price?.rawText ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}

              {analysis.errors.length > 0 && (
                <div className="mt-3 rounded-lg border border-[var(--error)]/40 bg-[var(--surface-muted)] px-3 py-2 text-xs">
                  <p className="font-semibold text-[var(--error)]">{t('competitors.importRejectTitle')}</p>
                  <ul className="mt-1 space-y-0.5 text-[var(--muted-foreground)]">
                    {analysis.errors.slice(0, 10).map((row) => (
                      <li key={`rej-${row.row}-${row.message}`}>
                        {t('competitors.importRow')} {row.row}: {row.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.duplicates.length > 0 && (
                <div className="mt-3 rounded-lg border border-[var(--warning)]/40 bg-[var(--surface-muted)] px-3 py-2 text-xs">
                  <p className="font-semibold text-[var(--warning)]">
                    {t('competitors.importDuplicateTitle')}
                  </p>
                  <ul className="mt-1 space-y-0.5 text-[var(--muted-foreground)]">
                    {analysis.duplicates.slice(0, 10).map((dup) => (
                      <li key={dup.name}>
                        {dup.name} — {t('competitors.importDuplicateOf')} {dup.existing}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.errors.length > 0 && (
                <ul className="mt-3 space-y-0.5 text-xs text-[var(--error)]">
                  {analysis.errors.slice(0, 10).map((row) => (
                    <li key={`${row.row}-${row.message}`}>
                      {t('competitors.importRow')} {row.row}: {row.message}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 flex items-center gap-2">
                <Button loading={busy} disabled={analysis.rows.length === 0} onClick={commit}>
                  {t('competitors.importCommit')}
                </Button>
              </div>
            </Card>
          )}

          {summary && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold">{t('competitors.importSummary')}</h3>
              <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2 lg:grid-cols-5">
                <li>
                  {t('competitors.importCreated')}: <strong>{summary.created}</strong>
                </li>
                <li>
                  {t('competitors.importSkipped')}: <strong>{summary.skipped}</strong>
                </li>
                <li>
                  {t('competitors.overviewServices')}: <strong>{summary.services}</strong>
                </li>
                <li>
                  {t('competitors.overviewPricing')}: <strong>{summary.prices}</strong>
                </li>
                <li>
                  {t('competitors.overviewEvidence')}: <strong>{summary.evidence}</strong>
                </li>
              </ul>
              {summary.errors.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-[var(--error)]">
                  {summary.errors.map((row) => (
                    <li key={row.name}>
                      {row.name}: {row.message}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
