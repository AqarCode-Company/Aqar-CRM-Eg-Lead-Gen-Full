import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  type DbHandle,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  writeBatch,
} from '@aqar/api-client';
import { parseCsvOffMainThread } from './csvParse';
import { seedDocumentId } from '../crm/seedService';
import { parseXlsxOffMainThread } from './xlsxParse';
const db: DbHandle = { kind: 'postgres-api' };
import { handleFirestoreError, OperationType } from '../crm/firestoreErrors';
import { inferWritableImportLocation } from './importLocation';
import { buildSearchText, buildSearchTokens, normalizeArabicText } from '@aqar/shared-utils';
import { extractPhoneCandidates } from '@aqar/shared-utils';
import type {
  ImportBatch,
  ImportRow,
  ImportSourceType,
  MappingTemplate,
  ReferenceDataBundle,
  WebsiteStatus,
} from '../crm/types';
import { enqueueAuditLog } from '../crm/auditService';
import { makeId, sha256Hex, toDate } from '../crm/firestoreHelpers';

export type CrmImportField =
  | 'ignore'
  | 'nameAr'
  | 'nameEn'
  | 'phone'
  | 'mobileWhatsapp'
  | 'email'
  | 'website'
  | 'demoUrl'
  | 'websiteStatus'
  | 'address'
  | 'regionLabel'
  | 'propertyType'
  | 'roomCount'
  | 'otaPlatforms'
  | 'googleRating'
  | 'reviewCount'
  | 'verificationStatus'
  | 'sourceLabel'
  | 'notes'
  | 'contactName'
  | 'contactTitle';

export interface ParsedSpreadsheetData {
  sourceType: ImportSourceType;
  fileName: string;
  fileHash: string;
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Array<Record<string, string>>;
  workbookBuffer?: ArrayBuffer;
}

export type DuplicateResolution = 'update' | 'skip' | 'insert_new';

export interface AnalyzedImportRow {
  rowIndex: number;
  raw: Record<string, string>;
  companyName: string;
  nameAr: string | null;
  nameEn: string | null;
  phoneRaw: string | null;
  phoneE164: string | null;
  mobileRaw: string | null;
  mobileE164: string | null;
  hasWhatsapp: boolean;
  whatsappUrl: string | null;
  email: string | null;
  website: string | null;
  demoUrl: string | null;
  websiteStatus: WebsiteStatus;
  address: string | null;
  regionLabel: string | null;
  inferredGovernorateId: string | null;
  inferredCityId: string | null;
  inferredAreaId: string | null;
  propertyType: string | null;
  roomCount: number | null;
  sourceId: string | null;
  tagIds: string[];
  notes: string | null;
  contactName: string | null;
  contactTitle: string | null;
  category: 'new' | 'duplicate' | 'invalid';
  matchedCompanyId: string | null;
  matchedCompanyName: string | null;
  resolution: DuplicateResolution;
  warnings: string[];
  errors: string[];
}

const HEADER_SYNONYMS: Record<CrmImportField, string[]> = {
  ignore: [],
  nameAr: ['name_ar', 'arabic_name', 'company_name', 'company', 'name', 'hotel', 'اسم الشركة', 'الاسم', 'اسم الفندق', 'المنشأة', 'الشركة'],
  nameEn: ['name_en', 'english_name', 'company_en', 'الاسم بالانجليزية', 'الاسم بالإنجليزية'],
  mobileWhatsapp: ['موبايل / واتساب', 'موبايل/واتساب', 'mobile / whatsapp', 'whatsapp', 'mobile_whatsapp', 'واتساب', 'الموبايل', 'موبايل', 'جوال'],
  phone: ['التليفون', 'الهاتف', 'رقم الهاتف', 'phone', 'tel', 'telephone'],
  email: ['إيميل', 'ايميل', 'email', 'e-mail', 'mail', 'البريد', 'البريد الإلكتروني'],
  websiteStatus: ['حالة الموقع', 'website_status', 'web_status'],
  demoUrl: ['رابط الديمو', 'لينك الديمو', 'ديمو', 'demo_url', 'demo url', 'demo link', 'demo'],
  website: ['الموقع الإلكتروني', 'رابط الموقع', 'website', 'url', 'web', 'site', 'الموقع'],
  address: ['العنوان', 'الموقع الجغرافي', 'address', 'location', 'street'],
  regionLabel: ['المنطقة', 'المحافظة', 'المدينة', 'الحي', 'الوحدة', 'المركز', 'region', 'unit', 'city', 'governorate', 'area'],
  propertyType: ['النوع', 'نوع المنشأة', 'التصنيف', 'property_type', 'type', 'category'],
  roomCount: ['عدد الغرف', 'الغرف', 'rooms', 'room_count', 'keys'],
  otaPlatforms: ['ota / منصات الحجز', 'منصات الحجز', 'ota', 'booking platforms'],
  googleRating: ['التقييم (google)', 'تقييم google', 'تقييم Google', 'تقييم جوجل', 'التقييم', 'google rating', 'rating'],
  reviewCount: ['عدد المراجعات', 'عدد تقييمات google', 'عدد تقييمات Google', 'عدد التقييمات', 'المراجعات', 'review count', 'reviews'],
  verificationStatus: ['حالة التوثيق', 'حالة التحقق', 'التوثيق', 'verification', 'verification status', 'verified', 'candidate'],
  sourceLabel: ['المصدر', 'source', 'lead source'],
  notes: ['ملاحظات / الزاوية', 'ملاحظات', 'وصف', 'notes', 'note', 'comment', 'comments'],
  contactName: ['contact', 'contact_name', 'manager', 'owner', 'اسم المسؤول', 'جهة الاتصال', 'المدير'],
  contactTitle: ['title', 'job_title', 'role', 'المسمى الوظيفي', 'الوظيفة'],
};

const MAPPING_PRIORITY: CrmImportField[] = [
  'nameAr',
  'nameEn',
  'websiteStatus',
  'mobileWhatsapp',
  'phone',
  'email',
  'demoUrl',
  'website',
  'otaPlatforms',
  'googleRating',
  'reviewCount',
  'verificationStatus',
  'sourceLabel',
  'propertyType',
  'roomCount',
  'regionLabel',
  'address',
  'notes',
  'contactName',
  'contactTitle',
];

const MAPS_URL_PATTERN =
  /^(https?:\/\/)?(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)/i;

/**
 * A Google Maps place page is a lead's source, not its own website: a column that repeats the
 * place URL must not land in the website field, where it would read as the company's site.
 */
export function isMapsPlaceUrl(value: string | null | undefined): boolean {
  return Boolean(value && MAPS_URL_PATTERN.test(value.trim()));
}

export function extractMapsPlaceUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (isMapsPlaceUrl(trimmed)) return trimmed;
  const embeddedUrls = trimmed.match(/https?:\/\/[^\s<>"'|]+/gi) ?? [];
  return embeddedUrls
    .map((url) => url.replace(/[),.;]+$/, ''))
    .find((url) => isMapsPlaceUrl(url)) ?? null;
}

/** Keep an official site when a source cell also includes a Google Maps place URL. */
export function extractCompanyWebsite(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const urls = trimmed.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  if (urls.length > 0) {
    const websiteUrl = urls
      .map((url) => url.replace(/[),.;]+$/, ''))
      .find((url) => !isMapsPlaceUrl(url));
    return websiteUrl ?? null;
  }
  return isMapsPlaceUrl(trimmed) ? null : trimmed;
}

/** Keep a Maps place URL as source evidence when it was supplied outside the source column. */
export function mapsPlaceEvidenceNote(
  rawWebsite: string | null | undefined,
  rawNotes: string | null | undefined,
  sourceLabel: string | null | undefined,
  explicitWebsiteStatus?: string | null,
): string | null {
  const url = extractMapsPlaceUrl(rawWebsite) ?? extractMapsPlaceUrl(explicitWebsiteStatus);
  if (!url || rawNotes?.includes(url) || sourceLabel?.includes(url)) return null;
  return `رابط صفحة المكان على خرائط Google: ${url}`;
}

export function suggestColumnMapping(headers: string[]): Record<string, CrmImportField> {
  const mapping: Record<string, CrmImportField> = {};
  const usedFields = new Set<CrmImportField>();

  // Pass 1: exact normalized matches first to avoid substring collisions (e.g. حالة الموقع vs الموقع)
  for (const header of headers) {
    const norm = normalizeArabicText(header);
    let matched: CrmImportField = 'ignore';
    for (const field of MAPPING_PRIORITY) {
      // Location is intentionally repeatable: unit/city and district/area columns must both
      // reach inference instead of silently discarding every geographic column after the first.
      if (usedFields.has(field) && field !== 'regionLabel') continue;
      if (HEADER_SYNONYMS[field].some((syn) => norm === normalizeArabicText(syn))) {
        matched = field;
        if (field !== 'regionLabel') usedFields.add(field);
        break;
      }
    }
    mapping[header] = matched;
  }

  // Pass 2: substring matches for unmapped headers
  for (const header of headers) {
    if (mapping[header] !== 'ignore') continue;
    const norm = normalizeArabicText(header);
    for (const field of MAPPING_PRIORITY) {
      if (usedFields.has(field) && field !== 'regionLabel') continue;
      if (HEADER_SYNONYMS[field].some((syn) => norm.includes(normalizeArabicText(syn)))) {
        mapping[header] = field;
        if (field !== 'regionLabel') usedFields.add(field);
        break;
      }
    }
  }

  return mapping;
}

export const MAX_IMPORT_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 50_000;
const MAX_PASTED_IMPORT_CHARS = 5 * 1024 * 1024;

function assertImportRowLimit(rows: Array<unknown>): void {
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new Error(`This import contains ${rows.length.toLocaleString('en-US')} rows. The current limit is ${MAX_IMPORT_ROWS.toLocaleString('en-US')} rows per import.`);
  }
}

function throwIfImportAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
}

const SPREADSHEET_EXTENSIONS = ['xlsx', 'xls', 'csv'];
const SPREADSHEET_MIME = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/octet-stream',
  '',
];

/** A picker's `accept` is a hint; this is the check. */
export function assertSpreadsheetFileType(file: { name: string; type?: string }): void {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!SPREADSHEET_EXTENSIONS.includes(ext)) {
    throw new Error('صيغة الملف غير مدعومة. المسموح: xlsx أو xls أو csv');
  }
  const mime = (file.type ?? '').toLowerCase();
  if (!SPREADSHEET_MIME.includes(mime)) {
    throw new Error('نوع الملف لا يطابق جدول بيانات');
  }
}

export async function parseSpreadsheetFile(
  file: File,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new Error('The selected file is larger than the 25 MB import limit.');
  }
  assertSpreadsheetFileType(file);
  throwIfImportAborted(signal);
  onProgress?.(0.05);
  const ext = file.name.split('.').pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();
  throwIfImportAborted(signal);
  onProgress?.(0.12);
  const hashArr = await crypto.subtle.digest('SHA-256', buffer);
  const fileHash = Array.from(new Uint8Array(hashArr))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  onProgress?.(0.2);

  if (ext === 'csv') {
    const text = new TextDecoder('utf-8').decode(buffer);
    const parsed = await parseCsvOffMainThread(text, { header: true, skipEmptyLines: true }, signal,
      (progress) => onProgress?.(0.2 + progress * 0.78));
    throwIfImportAborted(signal);
    assertImportRowLimit(parsed.rows);
    const headers = parsed.fields;
    const rows = parsed.rows.map((r) => cleanRowObject(r));
    onProgress?.(1);
    return {
      sourceType: 'csv',
      fileName: file.name,
      fileHash,
      sheetNames: ['Sheet1'],
      activeSheet: 'Sheet1',
      headers,
      rows,
    };
  }

  const parsed = await parseXlsxOffMainThread(buffer, undefined, signal,
    (progress) => onProgress?.(0.2 + progress * 0.78));
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);
  onProgress?.(1);
  return {
    sourceType: 'xlsx',
    fileName: file.name,
    fileHash,
    sheetNames: parsed.sheetNames,
    activeSheet: parsed.activeSheet,
    headers: parsed.headers,
    rows: parsed.rows,
    workbookBuffer: buffer,
  };
}

export async function switchWorkbookSheet(
  data: ParsedSpreadsheetData,
  sheetName: string,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  if (!data.workbookBuffer || !data.sheetNames.includes(sheetName)) return data;
  throwIfImportAborted(signal);
  const parsed = await parseXlsxOffMainThread(data.workbookBuffer, sheetName, signal, onProgress);
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);
  return {
    ...data,
    activeSheet: parsed.activeSheet,
    headers: parsed.headers,
    rows: parsed.rows,
  };
}

function cleanRowObject(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v === null || v === undefined ? '' : String(v).trim();
  }
  return out;
}

export async function fetchPublicGoogleSheet(
  url: string,
  idToken: string,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  throwIfImportAborted(signal);
  const resp = await fetch('/api/sheets/fetch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ url }),
    signal,
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Failed to fetch Google Sheet (${resp.status})`);
  }

  const payload = (await resp.json()) as { csv: string; title: string };
  if (payload.csv.length > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new Error('The selected Google Sheet is larger than the 25 MB import limit.');
  }
  throwIfImportAborted(signal);
  onProgress?.(0.2);
  const fileHash = await sha256Hex(payload.csv);
  const parsed = await parseCsvOffMainThread(payload.csv, {
    header: true,
    skipEmptyLines: true,
  }, signal, (progress) => onProgress?.(0.2 + progress * 0.78));
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);
  onProgress?.(1);

  return {
    sourceType: 'google_sheets',
    fileName: payload.title || 'Google Sheet',
    fileHash,
    sheetNames: ['Sheet1'],
    activeSheet: 'Sheet1',
    headers: parsed.fields,
    rows: parsed.rows.map((r) => cleanRowObject(r)),
  };
}

export async function parsePastedTableText(
  rawText: string,
  fileName = 'Pasted Table Data',
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error('Pasted table text is empty.');
  if (trimmed.length > MAX_PASTED_IMPORT_CHARS) {
    throw new Error('Pasted table data is larger than the 5 MB limit.');
  }
  throwIfImportAborted(signal);
  onProgress?.(0.1);
  const fileHash = await sha256Hex(trimmed);
  const parsed = await parseCsvOffMainThread(trimmed, {
    header: true,
    skipEmptyLines: 'greedy',
    delimitersToGuess: ['\t', ',', ';', '|'],
  }, signal, (progress) => onProgress?.(0.2 + progress * 0.78));
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);

  const headers = parsed.fields.map((h) => h.trim()).filter(Boolean);
  const firstHeader = headers[0];
  const rows = parsed.rows
    .map((r) => cleanRowObject(r))
    .filter((r) => {
      const nonEmptyValues = Object.values(r).filter((v) => v.length > 0);
      if (nonEmptyValues.length === 0) return false;
      if (firstHeader && !r[firstHeader] && nonEmptyValues.length <= 1) return false;
      return true;
    });

  if (headers.length === 0 || rows.length === 0) {
    throw new Error('Could not detect table columns and rows in pasted text.');
  }
  onProgress?.(1);
  return {
    sourceType: 'csv',
    fileName,
    fileHash,
    sheetNames: ['Pasted'],
    activeSheet: 'Pasted',
    headers,
    rows,
  };
}

/** A booking portal's own domain, not any address that merely mentions one. */
const OTA_HOST = /(^|\.)(booking\.com|airbnb\.[a-z.]{2,}|expedia\.[a-z.]{2,})$/i;

function isOtaWebsite(website: string): boolean {
  const raw = website.trim();
  if (!raw) return false;
  let hostname: string;
  try {
    hostname = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
  } catch {
    return false;
  }
  return OTA_HOST.test(hostname.replace(/\.$/, ''));
}

function inferWebsiteStatus(
  website: string | null,
  explicitStatus: string | null,
  otaPlatforms: string | null,
): WebsiteStatus {
  if (explicitStatus) {
    const norm = normalizeArabicText(explicitStatus);
    if (
      norm.includes('من غير موقع') ||
      norm.includes('بدون موقع') ||
      norm.includes('دومين فاضي') ||
      norm.includes('دومين باركيد') ||
      norm.includes('انستجرام بس') ||
      norm === 'none' ||
      norm === 'no' ||
      norm.includes('لا يوجد')
    ) {
      return 'none';
    }
    if (
      norm.includes('شركه حجوزات') ||
      norm.includes('بورتال') ||
      norm.includes('افيليت') ||
      norm.includes('affiliate') ||
      norm.includes('بوكينج انجن') ||
      norm.includes('ota') ||
      norm.includes('airbnb') ||
      norm.includes('booking pulse') ||
      norm.includes('براسبل') ||
      norm.includes('brassbell') ||
      norm.includes('دليل')
    ) {
      return 'ota_only';
    }
    if (
      norm.includes('الموقع واقع') ||
      norm.includes('موقعهم واقع') ||
      norm.includes('مخترق') ||
      norm.includes('قالب ضعيف') ||
      norm.includes('موقع قديم') ||
      norm.includes('موقع ضعيف') ||
      norm.includes('google sites') ||
      norm.includes('بسيط') ||
      norm.includes('محتاج فحص') ||
      norm.includes('مهمل') ||
      norm.includes('outdated') ||
      norm.includes('قديم')
    ) {
      return 'outdated';
    }
    if (norm.includes('موقع شغال') || norm.includes('موقع براند شغال') || norm === 'active' || norm.includes('نشط')) {
      return 'active';
    }
  }
  if (!website) {
    return otaPlatforms ? 'ota_only' : 'none';
  }
  if (isOtaWebsite(website)) return 'ota_only';
  return 'active';
}

function splitBilingualName(rawName: string): { nameAr: string | null; nameEn: string | null; display: string } {
  const cleaned = rawName.trim().replace(/\.$/, '').trim();
  if (!cleaned) return { nameAr: null, nameEn: null, display: '' };

  const parenMatch = cleaned.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const partA = (parenMatch[1] ?? '').trim();
    const partB = (parenMatch[2] ?? '').trim();
    const aHasAr = /[\u0600-\u06FF]/.test(partA);
    const bHasAr = /[\u0600-\u06FF]/.test(partB);
    if (aHasAr !== bHasAr) {
      return {
        nameAr: aHasAr ? partA : partB,
        nameEn: aHasAr ? partB : partA,
        display: aHasAr ? partA : partB,
      };
    }
  }

  // Handle "Elzaeem Hotel فندق الزعيم" pattern
  const mixedMatch = cleaned.match(/^([A-Za-z0-9\s\-&'./]+?)\s+([\u0600-\u06FF][\u0600-\u06FF\s0-9-]+)$/);
  if (mixedMatch) {
    return {
      nameEn: (mixedMatch[1] ?? '').trim(),
      nameAr: (mixedMatch[2] ?? '').trim(),
      display: (mixedMatch[2] ?? '').trim(),
    };
  }

  const hasAr = /[\u0600-\u06FF]/.test(cleaned);
  return {
    nameAr: hasAr ? cleaned : null,
    nameEn: hasAr ? null : cleaned,
    display: cleaned,
  };
}

function extractDomainFromNotes(notes: string | null): string | null {
  if (!notes) return null;
  const matches = notes.match(/\b(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s),;]*)?/gi);
  if (!matches) return null;
  const skipHosts = ['booking.com', 'wa.me', 'airbnb.com', 'facebook.com', 'instagram.com', 'google.com', 'maps.google'];
  for (const candidate of matches) {
    const lower = candidate.toLowerCase();
    if (skipHosts.some((host) => lower.includes(host))) continue;
    if (lower.includes('@') || lower.endsWith('.png') || lower.endsWith('.php') || lower.endsWith('.txt')) continue;
    const normalized = lower.startsWith('http://') || lower.startsWith('https://') ? candidate : `https://${candidate}`;
    return normalized.slice(0, 400);
  }
  return null;
}

/**
 * The source a row is attributed to, qualified the way the seeder writes sources.
 *
 * The seeded source ids are workspace-qualified (see `seedDocumentId`), so a bare `src_import`
 * here would point at a row that does not exist in this workspace.
 */
function resolveImportSourceId(ownerId: string, sourceLabel: string | null): string {
  if (!sourceLabel) return seedDocumentId(ownerId, 'src_import');
  const norm = normalizeArabicText(sourceLabel);
  if (norm.includes('google maps') || norm.includes('خرائط جوجل') || norm.includes('جوجل مابس')) {
    return seedDocumentId(ownerId, 'src_google_maps');
  }
  if (norm.includes('booking') || norm.includes('بوكينج')) {
    return seedDocumentId(ownerId, 'src_booking');
  }
  if (norm.includes('facebook') || norm.includes('فيسبوك')) {
    return seedDocumentId(ownerId, 'src_facebook');
  }
  if (norm.includes('instagram') || norm.includes('انستجرام')) {
    return seedDocumentId(ownerId, 'src_instagram');
  }
  return seedDocumentId(ownerId, 'src_import');
}

function inferTagIds(
  ownerId: string,
  websiteStatus: WebsiteStatus,
  explicitStatus: string | null,
  notes: string | null,
): string[] {
  const tags = new Set<string>();
  if (websiteStatus === 'none') tags.add(seedDocumentId(ownerId, 'tag_no_website'));
  if (websiteStatus === 'outdated') tags.add(seedDocumentId(ownerId, 'tag_outdated_website'));
  if (websiteStatus === 'ota_only') tags.add(seedDocumentId(ownerId, 'tag_ota_only'));
  const combined = normalizeArabicText(`${explicitStatus ?? ''} ${notes ?? ''}`);
  if (combined.includes('براند') || combined.includes('سلسله') || combined.includes('hilton') || combined.includes('sofitel') || combined.includes('kempinski') || combined.includes('steigenberger')) {
    tags.add(seedDocumentId(ownerId, 'tag_chain'));
  }
  return Array.from(tags).slice(0, 20);
}

const DUPLICATE_SCAN_PAGE_SIZE = 500;

/**
 * Walk a complete workspace collection in stable, bounded pages. Import accepts up to 50,000 rows,
 * so comparing against an arbitrary first page can create duplicates.
 */
async function* everyRecord(ownerId: string, name: 'companies' | 'contacts', signal?: AbortSignal) {
  const records = collection(db, 'workspaces', ownerId, name);
  let cursor: QueryDocumentSnapshot | null = null;
  for (;;) {
    throwIfImportAborted(signal);
    const page: QuerySnapshot = await getDocs(
      cursor
        ? query(records, orderBy('id', 'asc'), startAfter(cursor), limit(DUPLICATE_SCAN_PAGE_SIZE))
        : query(records, orderBy('id', 'asc'), limit(DUPLICATE_SCAN_PAGE_SIZE)),
      { signal },
    );
    yield* page.docs;
    if (page.docs.length < DUPLICATE_SCAN_PAGE_SIZE) return;
    const next: QueryDocumentSnapshot | null = page.docs[page.docs.length - 1] ?? null;
    if (!next || (cursor && next.id === cursor.id)) {
      throw new Error('Duplicate detection pagination did not advance; refusing to continue with incomplete matching.');
    }
    cursor = next;
  }
}

export async function analyzeImportRows(
  ownerId: string,
  rows: Array<Record<string, string>>,
  mapping: Record<string, CrmImportField>,
  defaults: { sectorId: string; countryId: string },
  refs: ReferenceDataBundle,
  signal?: AbortSignal,
  onProgress?: (processed: number, total: number) => void,
): Promise<AnalyzedImportRow[]> {
  throwIfImportAborted(signal);
  const byNormName = new Map<string, { id: string; name: string; countryId: string }>();
  const byPhone = new Map<string, { id: string; name: string }>();
  const byId = new Map<string, string>();
  for await (const docSnap of everyRecord(ownerId, 'companies', signal)) {
    const d = docSnap.data();
    if (d.isDeleted) continue;
    const displayName = String(d.nameAr || d.nameEn || '');
    const key = `${d.countryId}::${String(d.normalizedName)}`;
    byId.set(docSnap.id, displayName);
    byNormName.set(key, { id: docSnap.id, name: displayName, countryId: String(d.countryId) });
    if (d.phoneE164) byPhone.set(String(d.phoneE164), { id: docSnap.id, name: displayName });
  }
  // A mobile that differs from the company's own phone is stored on its contact. Without it in the
  // index a later row with that mobile and a different name matches nothing and creates a second
  // company for the same number. A company's own phone wins over a contact's.
  for await (const docSnap of everyRecord(ownerId, 'contacts', signal)) {
    const d = docSnap.data();
    const phone = d.phoneE164 ? String(d.phoneE164) : null;
    const companyId = String(d.companyId ?? '');
    const name = byId.get(companyId);
    if (d.isDeleted || !phone || name === undefined || byPhone.has(phone)) continue;
    byPhone.set(phone, { id: companyId, name });
  }
  throwIfImportAborted(signal);

  const country = refs.countries.find((c) => c.id === defaults.countryId);
  const callingCode = country?.callingCode ?? '+20';
  const seenInBatch = new Set<string>();
  const seenPhonesInBatch = new Map<string, string>();

  const analyzed: AnalyzedImportRow[] = [];
  for (let idx = 0; idx < rows.length; idx += 1) {
    const raw = rows[idx] ?? {};
    const pick = (field: CrmImportField): string | null => {
      for (const [header, mappedField] of Object.entries(mapping)) {
        if (mappedField === field && raw[header]) {
          return raw[header].trim();
        }
      }
      return null;
    };
    const pickAll = (field: CrmImportField): string[] =>
      Object.entries(mapping)
        .filter(([header, mappedField]) => mappedField === field && raw[header]?.trim())
        .map(([header]) => raw[header]!.trim());

    const rawNameAr = pick('nameAr');
    const rawNameEn = pick('nameEn');
    let nameAr = rawNameAr;
    let nameEn = rawNameEn;

    if (rawNameAr && !rawNameEn) {
      const split = splitBilingualName(rawNameAr);
      nameAr = split.nameAr;
      nameEn = split.nameEn;
    }

    const companyName = (nameAr || nameEn || '').trim().slice(0, 200);
    if (nameAr) nameAr = nameAr.slice(0, 200);
    if (nameEn) nameEn = nameEn.slice(0, 200);

    const rawPhoneCell = pick('phone');
    const rawMobileCell = pick('mobileWhatsapp');

    const phoneParsed = extractPhoneCandidates(rawPhoneCell, callingCode);
    const mobileParsed = extractPhoneCandidates(rawMobileCell, callingCode);

    // Prefer dedicated landline/primary phone if present, else fall back to mobile/WhatsApp
    const primaryPhoneRaw = phoneParsed.primaryRaw || mobileParsed.primaryRaw;
    const primaryPhoneE164 = phoneParsed.primaryE164 || mobileParsed.primaryE164;

    const mobileRaw = mobileParsed.primaryRaw;
    const mobileE164 = mobileParsed.primaryE164;
    const hasWhatsapp =
      mobileParsed.hasWhatsapp ||
      phoneParsed.hasWhatsapp ||
      Boolean(mobileE164 && mobileE164.startsWith('+201'));
    const whatsappUrl = mobileParsed.whatsappUrl ?? phoneParsed.whatsappUrl;

    const email = pick('email');
    const explicitWebsiteStatus = pick('websiteStatus');
    const otaPlatforms = pick('otaPlatforms');
    const rawNotes = pick('notes');
    const googleRating = pick('googleRating');
    const reviewCount = pick('reviewCount');
    const sourceLabel = pick('sourceLabel');
    const verificationStatus = pick('verificationStatus');

    const rawWebsite = pick('website');
    const mapsPlaceUrl = extractMapsPlaceUrl(rawWebsite);
    const website = mapsPlaceUrl ? null : rawWebsite ? extractCompanyWebsite(rawWebsite) : extractDomainFromNotes(rawNotes);
    const demoUrl = pick('demoUrl');
    const websiteStatus = inferWebsiteStatus(website, explicitWebsiteStatus, otaPlatforms);
    const address = pick('address')?.slice(0, 400) ?? null;
    // Preserve every mapped geographic column (e.g. markaz + village/district) as one
    // inference label. Previously only the first column survived and the rest were ignored.
    const regionParts = [...new Set(pickAll('regionLabel'))];
    const regionLabel = regionParts.length > 0 ? regionParts.join(' · ').slice(0, 180) : null;
    const {
      governorateId: inferredGovernorateId,
      cityId: inferredCityId,
      areaId: inferredAreaId,
    } = inferWritableImportLocation(
      {
        countryId: defaults.countryId,
        regionLabel,
        address,
      },
      refs.regions,
      ownerId,
      (id) => seedDocumentId(ownerId, id),
    );
    const propertyType = pick('propertyType')?.slice(0, 100) ?? null;
    const roomStr = pick('roomCount');
    const contactName = pick('contactName')?.slice(0, 160) ?? null;
    const contactTitle = pick('contactTitle')?.slice(0, 120) ?? null;

    // Compose rich audit notes keeping Google Rating, Reviews, OTA, Mobile/WhatsApp details, and Source
    const noteParts: string[] = [];
    if (explicitWebsiteStatus) {
      noteParts.push(`حالة الموقع: ${explicitWebsiteStatus}`);
    }
    if (googleRating || reviewCount) {
      const rPart = googleRating ? `التقييم ${googleRating}` : '';
      const revPart = reviewCount ? `(${reviewCount} مراجعة)` : '';
      noteParts.push(`Google: ${[rPart, revPart].filter(Boolean).join(' ')}`);
    }
    if (otaPlatforms) {
      noteParts.push(`منصات الحجز (OTA): ${otaPlatforms}`);
    }
    if (rawMobileCell && rawMobileCell !== primaryPhoneRaw) {
      noteParts.push(`موبايل / واتساب: ${rawMobileCell}`);
    }
    if (rawPhoneCell && phoneParsed.allE164.length > 1) {
      noteParts.push(`أرقام إضافية: ${rawPhoneCell}`);
    }
    if (verificationStatus) {
      noteParts.push(`حالة التوثيق: ${verificationStatus}`);
    }
    if (rawNotes) {
      noteParts.push(rawNotes);
    }
    if (sourceLabel) {
      noteParts.push(`المصدر: ${sourceLabel}`);
    }
    const mapsEvidenceNote = mapsPlaceEvidenceNote(rawWebsite, rawNotes, sourceLabel, explicitWebsiteStatus);
    if (mapsEvidenceNote) noteParts.push(mapsEvidenceNote);
    const notes = noteParts.length > 0 ? noteParts.join('\n').slice(0, 4000) : null;

    const sourceId = resolveImportSourceId(ownerId, sourceLabel);
    const tagIds = inferTagIds(ownerId, websiteStatus, explicitWebsiteStatus, rawNotes);

    const warnings: string[] = [];
    const errors: string[] = [];

    if (!companyName) {
      errors.push('Missing company name');
    }
    if (phoneParsed.warning && !primaryPhoneE164) {
      warnings.push(phoneParsed.warning);
    }
    if (mobileParsed.warning && !mobileE164) {
      warnings.push(mobileParsed.warning);
    }

    let roomCount: number | null = null;
    if (roomStr) {
      const parsedRoom = Number.parseInt(roomStr.replace(/[^\d]/g, ''), 10);
      if (!Number.isNaN(parsedRoom) && parsedRoom >= 0 && parsedRoom <= 50000) {
        roomCount = parsedRoom;
      } else {
        warnings.push(`Invalid room count "${roomStr}" ignored`);
      }
    }

    const normName = normalizeArabicText(companyName) || 'company';
    const nameKey = `${defaults.countryId}::${normName}`;
    const nameMatch = byNormName.get(nameKey);
    const phoneMatch =
      (primaryPhoneE164 ? byPhone.get(primaryPhoneE164) : undefined) ??
      (mobileE164 ? byPhone.get(mobileE164) : undefined);
    const existingMatch = nameMatch ?? phoneMatch;
    const batchPhoneMatch =
      (primaryPhoneE164 ? seenPhonesInBatch.get(primaryPhoneE164) : undefined) ??
      (mobileE164 ? seenPhonesInBatch.get(mobileE164) : undefined);
    if (batchPhoneMatch && normalizeArabicText(batchPhoneMatch) !== normName) {
      warnings.push(
        'Phone number is also present on another row in this import with a different company name; confirm whether the contact is shared before importing separately.',
      );
    }
    if (phoneMatch && nameMatch?.id !== phoneMatch.id && normalizeArabicText(phoneMatch.name) !== normName) {
      warnings.push(
        'Phone number matches a differently named company/contact; confirm whether the contact is shared before skipping or inserting as a separate company.',
      );
    }

    let category: AnalyzedImportRow['category'] = 'new';
    let matchedCompanyId: string | null = null;
    let matchedCompanyName: string | null = null;
    let resolution: DuplicateResolution = 'insert_new';

    if (errors.length > 0) {
      category = 'invalid';
      resolution = 'skip';
    } else if (existingMatch) {
      category = 'duplicate';
      matchedCompanyId = existingMatch.id;
      matchedCompanyName = existingMatch.name;
      resolution = 'skip';
    } else if (normName && seenInBatch.has(nameKey)) {
      category = 'duplicate';
      matchedCompanyName = `${companyName} (in same file)`;
      resolution = 'skip';
    } else if (normName) {
      seenInBatch.add(nameKey);
    }
    if (errors.length === 0 && companyName) {
      for (const phone of new Set([primaryPhoneE164, mobileE164].filter((value): value is string => Boolean(value)))) {
        if (!seenPhonesInBatch.has(phone)) seenPhonesInBatch.set(phone, companyName);
      }
    }

    analyzed.push({
      rowIndex: idx + 1,
      raw,
      companyName,
      nameAr,
      nameEn,
      phoneRaw: primaryPhoneRaw,
      phoneE164: primaryPhoneE164,
      mobileRaw,
      mobileE164,
      hasWhatsapp,
      whatsappUrl,
      email: email ? email.slice(0, 254) : null,
      website: website ? website.slice(0, 400) : null,
      demoUrl: demoUrl ? demoUrl.slice(0, 500) : null,
      websiteStatus,
      address,
      regionLabel,
      inferredGovernorateId,
      inferredCityId,
      inferredAreaId,
      propertyType,
      roomCount,
      sourceId,
      tagIds,
      notes,
      contactName,
      contactTitle,
      category,
      matchedCompanyId,
      matchedCompanyName,
      resolution,
      warnings,
      errors,
    });
    if ((idx + 1) % 250 === 0 || idx + 1 === rows.length) {
      onProgress?.(idx + 1, rows.length);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      throwIfImportAborted(signal);
    }
  }
  return analyzed;
}

export async function executeImportBatch(
  ownerId: string,
  actorLabel: string,
  meta: {
    sourceType: ImportSourceType;
    fileName: string;
    fileHash: string;
    sheetName: string | null;
    defaultSectorId: string;
    defaultCountryId: string;
    defaultRegionId: string | null;
  },
  analyzedRows: AnalyzedImportRow[],
  refs: ReferenceDataBundle,
  onProgress?: (processed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<ImportBatch> {
  const batchId = makeId();
  const batchRef = doc(collection(db, 'workspaces', ownerId, 'importBatches'), batchId);
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  // What has really been saved. The counters run ahead while a chunk is being built, so a chunk whose
  // write is refused must not be counted on the batch.
  let saved = { createdCount, updatedCount, skippedCount, errorCount };
  const closeEarly = async (status: 'cancelled' | 'failed'): Promise<ImportBatch> => {
    ({ createdCount, updatedCount, skippedCount, errorCount } = saved);
    const finalBatch = writeBatch(db);
    finalBatch.update(batchRef, {
      status,
      createdCount,
      updatedCount,
      skippedCount,
      errorCount,
      updatedAt: serverTimestamp(),
    });
    await finalBatch.commit();
    return {
      id: batchId, ownerId, ...meta, status,
      totalRows: analyzedRows.length, createdCount, updatedCount, skippedCount, errorCount,
      undoneAt: null, createdAt: new Date(), updatedAt: new Date(),
    };
  };

  try {
    await setDoc(batchRef, {
      ownerId,
      sourceType: meta.sourceType,
      fileName: meta.fileName.slice(0, 260),
      fileHash: meta.fileHash.slice(0, 128),
      sheetName: meta.sheetName ? meta.sheetName.slice(0, 120) : null,
      defaultSectorId: meta.defaultSectorId,
      defaultCountryId: meta.defaultCountryId,
      defaultRegionId: meta.defaultRegionId,
      status: 'processing',
      totalRows: analyzedRows.length,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      undoneAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const gov = refs.regions.find((r) => r.id === meta.defaultRegionId);
    // Process in safe chunks of 100 rows (max ~220 writes per batch < 500 Firestore limit)
    const CHUNK_SIZE = 100;
    for (let i = 0; i < analyzedRows.length; i += CHUNK_SIZE) {
      if (signal?.aborted) return await closeEarly('cancelled');
      const chunk = analyzedRows.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const row of chunk) {
        const importRowId = makeId();
        const importRowRef = doc(collection(db, 'workspaces', ownerId, 'importRows'), importRowId);

        if (row.category === 'invalid' || row.errors.length > 0) {
          errorCount++;
          batch.set(importRowRef, {
            ownerId,
            batchId,
            rowIndex: row.rowIndex,
            status: 'error',
            companyId: null,
            companyName: row.companyName || null,
            actionTaken: 'error',
            previousSnapshot: null,
            errorMessage: row.errors.join('; ').slice(0, 500),
            warningMessage: row.warnings.join('; ').slice(0, 500) || null,
            createdAt: serverTimestamp(),
          });
          continue;
        }

        if (row.category === 'duplicate' && row.resolution === 'skip') {
          skippedCount++;
          batch.set(importRowRef, {
            ownerId,
            batchId,
            rowIndex: row.rowIndex,
            status: 'skipped',
            companyId: row.matchedCompanyId,
            companyName: row.companyName || null,
            actionTaken: 'skip',
            previousSnapshot: null,
            errorMessage: null,
            warningMessage: row.warnings.join('; ').slice(0, 500) || null,
            createdAt: serverTimestamp(),
          });
          continue;
        }

        if (row.category === 'duplicate' && row.resolution === 'update' && row.matchedCompanyId) {
          const existingRef = doc(
            collection(db, 'workspaces', ownerId, 'companies'),
            row.matchedCompanyId,
          );
          const existingSnap = await getDoc(existingRef);
          if (existingSnap.exists()) {
            const prev = existingSnap.data();
            const previousSnapshot: Record<string, unknown> = {
              nameAr: prev.nameAr ?? null,
              nameEn: prev.nameEn ?? null,
              phone: prev.phone ?? null,
              phoneE164: prev.phoneE164 ?? null,
              email: prev.email ?? null,
              website: prev.website ?? null,
              demoUrl: prev.demoUrl ?? null,
              websiteStatus: prev.websiteStatus ?? 'unknown',
              address: prev.address ?? null,
              regionLabel: prev.regionLabel ?? null,
              governorateId: prev.governorateId ?? null,
              cityId: prev.cityId ?? null,
              areaId: prev.areaId ?? null,
              propertyType: prev.propertyType ?? null,
              roomCount: prev.roomCount ?? null,
              notes: prev.notes ?? null,
              updatedAtMs: toDate(prev.updatedAt)?.getTime() ?? 0,
            };

            const nextNameAr = row.nameAr ?? prev.nameAr ?? null;
            const nextNameEn = row.nameEn ?? prev.nameEn ?? null;
            const nextRegionLabel = row.regionLabel ?? prev.regionLabel ?? gov?.nameAr ?? null;
            const nextLoc = inferWritableImportLocation(
              {
                countryId: String(prev.countryId || meta.defaultCountryId),
                governorateId: (prev.governorateId as string | null) ?? meta.defaultRegionId ?? row.inferredGovernorateId,
                cityId: (prev.cityId as string | null) ?? row.inferredCityId,
                areaId: (prev.areaId as string | null) ?? row.inferredAreaId,
                regionLabel: nextRegionLabel,
                address: row.address ?? (prev.address as string | null),
              },
              refs.regions,
              ownerId,
              (id) => seedDocumentId(ownerId, id),
            );
            const resolvedGovObj = refs.regions.find((r) => r.id === nextLoc.governorateId);
            const resolvedCityObj = refs.regions.find((r) => r.id === nextLoc.cityId);
            const searchParts = [
              nextNameAr,
              nextNameEn,
              row.address ?? prev.address,
              nextRegionLabel,
              resolvedGovObj?.nameAr,
              resolvedGovObj?.nameEn,
              resolvedCityObj?.nameAr,
              resolvedCityObj?.nameEn,
              row.phoneRaw ?? prev.phone,
              row.phoneE164 ?? prev.phoneE164,
            ];

            batch.update(existingRef, {
              nameAr: nextNameAr,
              nameEn: nextNameEn,
              normalizedName: normalizeArabicText(nextNameAr || nextNameEn || ''),
              governorateId: nextLoc.governorateId,
              cityId: nextLoc.cityId,
              areaId: nextLoc.areaId,
              phone: row.phoneRaw ?? prev.phone ?? null,
              phoneE164: row.phoneE164 ?? prev.phoneE164 ?? null,
              email: row.email ?? prev.email ?? null,
              website: row.website ?? prev.website ?? null,
              demoUrl: row.demoUrl ?? prev.demoUrl ?? null,
              websiteStatus: row.website ? row.websiteStatus : (prev.websiteStatus ?? 'unknown'),
              address: row.address ?? prev.address ?? null,
              regionLabel: nextRegionLabel,
              propertyType: row.propertyType ?? prev.propertyType ?? null,
              roomCount: row.roomCount ?? prev.roomCount ?? null,
              notes: row.notes ?? prev.notes ?? null,
              searchTokens: buildSearchTokens(searchParts),
              searchText: buildSearchText(searchParts),
              updatedAt: serverTimestamp(),
            });

            updatedCount++;
            batch.set(importRowRef, {
              ownerId,
              batchId,
              rowIndex: row.rowIndex,
              status: 'updated',
              companyId: row.matchedCompanyId,
              companyName: row.companyName,
              actionTaken: 'update',
              previousSnapshot,
              errorMessage: null,
              warningMessage: row.warnings.join('; ').slice(0, 500) || null,
              createdAt: serverTimestamp(),
            });
            continue;
          }
        }

        // Insert new record
        const companyId = makeId();
        const regionLabel = row.regionLabel || gov?.nameAr || null;
        const resolvedLoc = inferWritableImportLocation(
          {
            countryId: meta.defaultCountryId,
            governorateId: row.inferredGovernorateId ?? meta.defaultRegionId,
            cityId: row.inferredCityId,
            areaId: row.inferredAreaId,
            regionLabel,
            address: row.address,
          },
          refs.regions,
          ownerId,
          (id) => seedDocumentId(ownerId, id),
        );
        const resolvedGovernorateId = resolvedLoc.governorateId;
        const resolvedCityId = resolvedLoc.cityId;
        const govObj = refs.regions.find((r) => r.id === resolvedGovernorateId) ?? gov;
        const cityObj = refs.regions.find((r) => r.id === resolvedCityId);
        const searchParts = [
          row.nameAr,
          row.nameEn,
          row.address,
          regionLabel,
          govObj?.nameAr,
          govObj?.nameEn,
          cityObj?.nameAr,
          cityObj?.nameEn,
          row.phoneRaw,
          row.phoneE164,
          row.mobileRaw,
          row.mobileE164,
        ];

        batch.set(doc(collection(db, 'workspaces', ownerId, 'companies'), companyId), {
          ownerId,
          nameAr: row.nameAr,
          nameEn: row.nameEn,
          normalizedName: normalizeArabicText(row.companyName) || 'company',
          sectorId: meta.defaultSectorId,
          countryId: meta.defaultCountryId,
          governorateId: resolvedGovernorateId,
          cityId: resolvedCityId,
          areaId: resolvedLoc.areaId,
          regionLabel,
          propertyType: row.propertyType,
          roomCount: row.roomCount,
          address: row.address,
          phone: row.phoneRaw,
          phoneE164: row.phoneE164,
          email: row.email,
          website: row.website,
          demoUrl: row.demoUrl,
          websiteStatus: row.websiteStatus,
          sourceId: row.sourceId || seedDocumentId(ownerId, 'src_import'),
          tagIds: row.tagIds,
          currentStageCode: 'new',
          lastContactAt: null,
          nextAction: null,
          nextActionDueAt: null,
          notes: row.notes,
          searchTokens: buildSearchTokens(searchParts),
          searchText: buildSearchText(searchParts),
          importBatchId: batchId,
          isDeleted: false,
          deletedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Create a dedicated primary WhatsApp/Mobile contact if distinct mobile/WhatsApp or explicit contactName exists
        let createdContactId: string | null = null;
        if (
          row.contactName ||
          (row.mobileE164 && (row.mobileE164 !== row.phoneE164 || row.hasWhatsapp))
        ) {
          const contactId = makeId();
          createdContactId = contactId;
          batch.set(doc(collection(db, 'workspaces', ownerId, 'contacts'), contactId), {
            ownerId,
            companyId,
            fullName: row.contactName || (row.hasWhatsapp ? 'واتساب / الحجوزات' : 'مسؤول الحجوزات'),
            jobTitle: row.contactTitle || (row.hasWhatsapp ? 'WhatsApp / Mobile' : null),
            phone: row.mobileRaw || row.phoneRaw,
            phoneE164: row.mobileE164 || row.phoneE164,
            email: row.email,
            hasWhatsapp: row.hasWhatsapp,
            preferredLanguage: row.nameAr ? 'ar' : 'en',
            isPrimary: true,
            notes: row.whatsappUrl ? `WhatsApp: ${row.whatsappUrl}` : null,
            isDeleted: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        createdCount++;
        batch.set(importRowRef, {
          ownerId,
          batchId,
          rowIndex: row.rowIndex,
          status: 'created',
          companyId,
          companyName: row.companyName.slice(0, 200),
          actionTaken: 'create',
          // `crm.import_rows` has no column for the contact, and the API refuses a field it does not
          // have, which failed every import that created a company. A created row has no earlier
          // state to keep, so what the undo needs to know about it is kept here.
          previousSnapshot: createdContactId ? { createdContactId } : null,
          errorMessage: null,
          warningMessage: row.warnings.join('; ').slice(0, 500) || null,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      saved = { createdCount, updatedCount, skippedCount, errorCount };
      onProgress?.(Math.min(i + chunk.length, analyzedRows.length), analyzedRows.length);
    }

    if (signal?.aborted) return await closeEarly('cancelled');

    const finalBatch = writeBatch(db);
    finalBatch.update(batchRef, {
      status: 'completed',
      createdCount,
      updatedCount,
      skippedCount,
      errorCount,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(finalBatch, ownerId, {
      actorLabel,
      action: 'import',
      entity: 'import_batch',
      entityId: batchId,
      previousValues: null,
      newValues: {
        fileName: meta.fileName,
        totalRows: analyzedRows.length,
        createdCount,
        updatedCount,
        skippedCount,
        errorCount,
      },
      changedFields: ['status', 'createdCount', 'updatedCount'],
    });
    await finalBatch.commit();

    return {
      id: batchId,
      ownerId,
      ...meta,
      status: 'completed',
      totalRows: analyzedRows.length,
      createdCount,
      updatedCount,
      skippedCount,
      errorCount,
      undoneAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    if (signal?.aborted) return await closeEarly('cancelled');
    // Left on "processing" the batch could never be undone, although earlier chunks are saved. If
    // this write is refused too, the first error is still the one to report.
    await closeEarly('failed').catch(() => undefined);
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${ownerId}/importBatches/${batchId}`);
  }
}

/**
 * How many rows the undo reads per page.
 *
 * The rollback used to read the first 1,000 rows of a batch and then mark the whole batch undone,
 * so an import larger than that was half reverted while the operator was told it was complete. The
 * read now walks the batch on a stable cursor and the parent record is only marked undone once
 * every page has been written. Ordering is by document id, which the API's keyset cursor reads, so
 * no field has to be indexed for this and a page cannot shift under the walk.
 */
const UNDO_PAGE_SIZE = 500;

export async function undoImportBatch(
  ownerId: string,
  actorLabel: string,
  batchRecord: ImportBatch,
): Promise<{ softDeleted: number; restored: number; skippedModified: number }> {
  try {
    let softDeleted = 0;
    let restored = 0;
    let skippedModified = 0;
    const batchCompletedMs = batchRecord.updatedAt?.getTime() ?? Date.now();
    const rowsRef = collection(db, 'workspaces', ownerId, 'importRows');

    let cursor: QueryDocumentSnapshot | null = null;
    for (;;) {
      const rowsSnap = await getDocs(
        cursor
          ? query(
              rowsRef,
              where('batchId', '==', batchRecord.id),
              orderBy('id', 'asc'),
              startAfter(cursor),
              limit(UNDO_PAGE_SIZE),
            )
          : query(
              rowsRef,
              where('batchId', '==', batchRecord.id),
              orderBy('id', 'asc'),
              limit(UNDO_PAGE_SIZE),
            ),
      );
      if (rowsSnap.empty) break;

      const rows: ImportRow[] = rowsSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          batchId: String(data.batchId),
          rowIndex: Number(data.rowIndex),
          status: data.status,
          companyId: data.companyId ?? null,
          companyName: data.companyName ?? null,
          contactId:
            (data.previousSnapshot as { createdContactId?: string } | null)?.createdContactId ?? null,
          actionTaken: String(data.actionTaken),
          previousSnapshot: (data.previousSnapshot as Record<string, unknown>) ?? null,
          errorMessage: data.errorMessage ?? null,
          warningMessage: data.warningMessage ?? null,
          createdAt: toDate(data.createdAt),
        };
      });

      // Validate the entire page before mutating any company. Unknown or incomplete row records
      // must stop the rollback rather than allowing the parent batch to be marked undone.
      for (const row of rows) {
        if (!['created', 'updated', 'skipped', 'error', 'undone'].includes(row.status)) {
          throw new Error(`Cannot safely undo import row ${row.id}: unsupported status ${String(row.status)}.`);
        }
        if (row.status === 'created' && !row.companyId) {
          throw new Error(`Cannot safely undo import row ${row.id}: created company id is missing.`);
        }
        if (row.status === 'updated' && !row.previousSnapshot) {
          throw new Error(`Cannot safely undo import row ${row.id}: previous company snapshot is missing.`);
        }
      }

      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100);
        const batch = writeBatch(db);

        for (const row of chunk) {
          if (!row.companyId || row.status === 'undone' || row.status === 'skipped' || row.status === 'error') {
            continue;
          }
          const companyRef = doc(collection(db, 'workspaces', ownerId, 'companies'), row.companyId);

          if (row.status === 'created') {
            // The contact this row created belongs to the company being removed, so it goes too.
            // Rows written before the id was recorded have none and are left as they are.
            if (row.contactId) {
              batch.update(doc(collection(db, 'workspaces', ownerId, 'contacts'), row.contactId), {
                isDeleted: true,
                updatedAt: serverTimestamp(),
              });
            }
            batch.update(doc(collection(db, 'workspaces', ownerId, 'importRows'), row.id), {
              status: 'undone',
            });
            // Last: the API refuses a write to a record whose company is already deleted.
            batch.update(companyRef, {
              isDeleted: true,
              deletedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            softDeleted++;
          } else if (row.status === 'updated' && row.previousSnapshot) {
            const currentSnap = await getDoc(companyRef);
            if (currentSnap.exists()) {
              const currentUpdated = toDate(currentSnap.data().updatedAt)?.getTime() ?? 0;
              // Safe restoration: only restore if not subsequently edited after batch completion (+10s tolerance)
              if (currentUpdated <= batchCompletedMs + 15000) {
                const snap = row.previousSnapshot;
                const nameAr = (snap.nameAr as string | null) ?? null;
                const nameEn = (snap.nameEn as string | null) ?? null;
                const regionLabel = (snap.regionLabel as string | null) ?? null;
                const phone = (snap.phone as string | null) ?? null;
                const phoneE164 = (snap.phoneE164 as string | null) ?? null;
                const searchParts = [nameAr, nameEn, snap.address as string | null, regionLabel, phone, phoneE164];

                batch.update(companyRef, {
                  nameAr,
                  nameEn,
                  normalizedName: normalizeArabicText(nameAr || nameEn || ''),
                  phone,
                  phoneE164,
                  email: (snap.email as string | null) ?? null,
                  website: (snap.website as string | null) ?? null,
                  demoUrl: (snap.demoUrl as string | null) ?? null,
                  websiteStatus: (snap.websiteStatus as WebsiteStatus) ?? 'unknown',
                  address: (snap.address as string | null) ?? null,
                  regionLabel,
                  // Snapshots written before these were recorded leave the company's place alone.
                  ...('governorateId' in snap
                    ? {
                        governorateId: (snap.governorateId as string | null) ?? null,
                        cityId: (snap.cityId as string | null) ?? null,
                        areaId: (snap.areaId as string | null) ?? null,
                      }
                    : {}),
                  propertyType: (snap.propertyType as string | null) ?? null,
                  roomCount: typeof snap.roomCount === 'number' ? snap.roomCount : null,
                  notes: (snap.notes as string | null) ?? null,
                  searchTokens: buildSearchTokens(searchParts),
                  searchText: buildSearchText(searchParts),
                  updatedAt: serverTimestamp(),
                });
                restored++;
                batch.update(doc(collection(db, 'workspaces', ownerId, 'importRows'), row.id), {
                  status: 'undone',
                });
              } else {
                // The company changed after the batch, so it is left alone. The row stays open:
                // marking it undone here would hide a restore that never happened from a later undo.
                skippedModified++;
              }
            } else {
              // Nothing left to restore, so the row is settled.
              restored++;
              batch.update(doc(collection(db, 'workspaces', ownerId, 'importRows'), row.id), {
                status: 'undone',
              });
            }
          }
        }

        await batch.commit();
      }

      // The cursor is the page's last document, so the next read starts after it. A page that did
      // not move the cursor would loop forever and report a rollback that never happened.
      const last = rowsSnap.docs[rowsSnap.docs.length - 1];
      // An empty page ends the walk; there is no cursor to carry forward.
      if (!last) break;
      if (cursor && last.id === cursor.id) {
        throw new Error(
          'import undo pagination did not advance; the batch is left not undone so a partial rollback is never reported as complete',
        );
      }
      cursor = last;
      if (rowsSnap.docs.length < UNDO_PAGE_SIZE) break;
    }

    // A rollback that could not restore every row is not a completed undo. The batch keeps its
    // status so a later undo can retry the rows that were left open, and the counts go to the audit
    // log either way. Marking it undone here was the second path that reported a partial rollback
    // as complete, after the row-level fall-through was closed.
    const partial = skippedModified > 0;
    const finalBatch = writeBatch(db);
    // The batch's own time is what tells a later edit apart from the import, so a partial undo does
    // not move it: a second attempt would otherwise take the owner's edits for the import's.
    if (!partial) {
      finalBatch.update(doc(collection(db, 'workspaces', ownerId, 'importBatches'), batchRecord.id), {
        status: 'undone',
        undoneAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    enqueueAuditLog(finalBatch, ownerId, {
      actorLabel,
      action: 'import_undo',
      entity: 'import_batch',
      entityId: batchRecord.id,
      previousValues: { status: batchRecord.status },
      newValues: {
        status: partial ? batchRecord.status : 'undone',
        undoOutcome: partial ? 'partial' : 'completed',
        softDeleted,
        restored,
        skippedModified,
      },
      changedFields: partial ? ['undoOutcome'] : ['status', 'undoneAt', 'undoOutcome'],
    });
    await finalBatch.commit();

    return { softDeleted, restored, skippedModified };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${ownerId}/importBatches/${batchRecord.id}/undo`);
  }
}

export async function listImportBatches(ownerId: string, signal?: AbortSignal): Promise<ImportBatch[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', ownerId, 'importBatches'), orderBy('createdAt', 'desc'), limit(25)),
      { signal },
    );
    return snap.docs.map((b) => {
      const d = b.data();
      return {
        id: b.id,
        ownerId: String(d.ownerId),
        sourceType: d.sourceType,
        fileName: String(d.fileName),
        fileHash: String(d.fileHash),
        sheetName: d.sheetName ?? null,
        defaultSectorId: d.defaultSectorId ?? null,
        defaultCountryId: d.defaultCountryId ?? null,
        defaultRegionId: d.defaultRegionId ?? null,
        status: d.status,
        totalRows: Number(d.totalRows ?? 0),
        createdCount: Number(d.createdCount ?? 0),
        updatedCount: Number(d.updatedCount ?? 0),
        skippedCount: Number(d.skippedCount ?? 0),
        errorCount: Number(d.errorCount ?? 0),
        undoneAt: toDate(d.undoneAt),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/importBatches`);
  }
}

export async function listMappingTemplates(ownerId: string, signal?: AbortSignal): Promise<MappingTemplate[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', ownerId, 'mappingTemplates'), limit(30)),
      { signal },
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        name: String(data.name),
        mapping: (data.mapping as Record<string, string>) ?? {},
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/mappingTemplates`);
  }
}

export async function saveMappingTemplate(
  ownerId: string,
  name: string,
  mapping: Record<string, CrmImportField>,
): Promise<void> {
  const id = makeId();
  try {
    await setDoc(doc(collection(db, 'workspaces', ownerId, 'mappingTemplates'), id), {
      ownerId,
      name: name.trim().slice(0, 120),
      mapping,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/mappingTemplates/${id}`);
  }
}
