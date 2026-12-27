import Papa from 'papaparse';
import { resolveCompanyLocation } from './location';
import type { Company, Contact, ReferenceDataBundle } from './types';

/**
 * Protects against spreadsheet formula injection (CSV/Excel Injection)
 * by prefixing cells beginning with =, +, -, @, \t, or \r with a single quote.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.length === 0) return '';
  const firstChar = str[0];
  if (
    firstChar === '=' ||
    firstChar === '+' ||
    firstChar === '-' ||
    firstChar === '@' ||
    firstChar === '\t' ||
    firstChar === '\r'
  ) {
    return `'${str}`;
  }
  return str;
}

export function buildContactExportRows(
  contacts: Contact[],
  companyNameMap: Map<string, string>,
  locale: 'ar' | 'en',
): Array<Record<string, string>> {
  return contacts.map((ct) => ({
    ID: sanitizeSpreadsheetCell(ct.id),
    Full_Name: sanitizeSpreadsheetCell(ct.fullName),
    Job_Title: sanitizeSpreadsheetCell(ct.jobTitle ?? ''),
    Company: sanitizeSpreadsheetCell(companyNameMap.get(ct.companyId) ?? ct.companyId),
    Phone_Raw: sanitizeSpreadsheetCell(ct.phone ?? ''),
    Phone_E164: sanitizeSpreadsheetCell(ct.phoneE164 ?? ''),
    Email: sanitizeSpreadsheetCell(ct.email ?? ''),
    WhatsApp: ct.hasWhatsapp ? (locale === 'ar' ? 'نعم' : 'Yes') : (locale === 'ar' ? 'لا' : 'No'),
    Preferred_Language: ct.preferredLanguage === 'en' ? 'English' : 'Arabic',
    Primary_Contact: ct.isPrimary ? (locale === 'ar' ? 'نعم' : 'Yes') : (locale === 'ar' ? 'لا' : 'No'),
    Notes: sanitizeSpreadsheetCell(ct.notes ?? ''),
  }));
}

export function buildCompanyExportRows(
  companies: Company[],
  refs: ReferenceDataBundle,
  locale: 'ar' | 'en',
): Array<Record<string, string | number>> {
  const sectorMap = new Map(refs.sectors.map((s) => [s.id, s]));
  const sourceMap = new Map(refs.sources.map((s) => [s.id, s]));

  return companies.map((c) => {
    const sector = sectorMap.get(c.sectorId);
    const source = c.sourceId ? sourceMap.get(c.sourceId) : undefined;
    const loc = resolveCompanyLocation(c, refs, locale);

    return {
      ID: sanitizeSpreadsheetCell(c.id),
      Name_AR: sanitizeSpreadsheetCell(c.nameAr ?? ''),
      Name_EN: sanitizeSpreadsheetCell(c.nameEn ?? ''),
      Sector: sanitizeSpreadsheetCell(
        sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : c.sectorId,
      ),
      Country: sanitizeSpreadsheetCell(loc.countryName ?? c.countryId),
      Governorate: sanitizeSpreadsheetCell(loc.governorateName ?? ''),
      City: sanitizeSpreadsheetCell(loc.cityName ?? loc.rawLabel ?? ''),
      Property_Type: sanitizeSpreadsheetCell(c.propertyType ?? ''),
      Room_Count: c.roomCount ?? '',
      Phone_Raw: sanitizeSpreadsheetCell(c.phone ?? ''),
      Phone_E164: sanitizeSpreadsheetCell(c.phoneE164 ?? ''),
      Email: sanitizeSpreadsheetCell(c.email ?? ''),
      Website: sanitizeSpreadsheetCell(c.website ?? ''),
      Demo_URL: sanitizeSpreadsheetCell(c.demoUrl ?? ''),
      Website_Status: sanitizeSpreadsheetCell(c.websiteStatus),
      Stage: sanitizeSpreadsheetCell(c.currentStageCode ?? ''),
      Source: sanitizeSpreadsheetCell(
        source ? (locale === 'ar' ? source.nameAr : source.nameEn) : '',
      ),
      Next_Action: sanitizeSpreadsheetCell(c.nextAction ?? ''),
      Address: sanitizeSpreadsheetCell(c.address ?? ''),
      Notes: sanitizeSpreadsheetCell(c.notes ?? ''),
    };
  });
}

export function exportRowsToCsv(
  rows: Array<Record<string, string | number>>,
  fileName: string,
): void {
  const csv = Papa.unparse(rows);
  // Prepend UTF-8 BOM so Microsoft Excel renders Arabic text cleanly
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerBrowserDownload(blob, fileName.endsWith('.csv') ? fileName : `${fileName}.csv`);
}

/** The workbook library is loaded on the first export, so a screen that lists rows does not carry it. */
export async function exportRowsToXlsx(
  rows: Array<Record<string, string | number>>,
  fileName: string,
  sheetName = 'Companies',
): Promise<void> {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBrowserDownload(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
