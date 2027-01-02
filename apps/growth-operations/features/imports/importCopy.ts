import { formatAppError } from '@aqar/shared-utils';
import type { ImportBatch } from '../crm/types';

const en = {
  category: { new: 'New', duplicate: 'Duplicate', invalid: 'Invalid' },
  sameFile: 'repeated in this file',
  skipped: 'skipped',
  errors: 'errors',
  failedTitle: 'The import stopped before it finished',
  failedBody:
    'Rows from the parts that finished are already saved. Undo this import from the history below before you import the file again, so nothing is added twice.',
  newImport: 'New import',
  historyFailed: 'The import history could not be loaded.',
  retry: 'Try again',
  missingName: 'The company name is missing',
  invalidPhone: (value: string) => `The phone number is not valid: ${value}`,
  shortPhone: (value: string) => `The Egyptian phone number is too short: ${value}`,
  saudiPhone: (value: string) => `The Saudi phone number has the wrong length: ${value}`,
  roomCount: (value: string) => `The room count was ignored because it is not valid: ${value}`,
  sharedPhone: 'The phone number matches a differently named company/contact. Confirm whether it is shared before skipping or importing separately.',
  sharedPhoneInBatch: 'The phone number also appears on another row in this import with a different company name. Confirm whether the contact is shared before importing separately.',
  tooManyRows: 'The file has more rows than one import can take. The limit is 50,000 rows.',
  tooLarge: 'The file is larger than the 25 MB limit.',
  pasteTooLarge: 'The pasted text is larger than the 5 MB limit.',
  pasteUnreadable: 'No columns and rows were found in the pasted text. Include the header row.',
  unsupported: 'This file type is not supported. Use xlsx, xls or csv.',
  notSpreadsheet: 'This file is not a spreadsheet.',
};

const ar: typeof en = {
  category: { new: 'جديد', duplicate: 'مكرر', invalid: 'غير صالح' },
  sameFile: 'مكرر في نفس الملف',
  skipped: 'تخطي',
  errors: 'أخطاء',
  failedTitle: 'الاستيراد وقف قبل ما يكمل',
  failedBody:
    'الصفوف اللي خلصت قبل التوقف اتحفظت بالفعل. اعمل تراجع عن الاستيراد ده من السجل تحت قبل ما تستورد الملف تاني، عشان مفيش حاجة تتكرر.',
  newImport: 'استيراد جديد',
  historyFailed: 'تعذّر تحميل سجل الاستيراد.',
  retry: 'حاول تاني',
  missingName: 'اسم الشركة ناقص',
  invalidPhone: (value) => `رقم التليفون غير صالح: ${value}`,
  shortPhone: (value) => `رقم التليفون المصري ناقص أرقام: ${value}`,
  saudiPhone: (value) => `عدد أرقام التليفون السعودي غير صحيح: ${value}`,
  roomCount: (value) => `عدد الغرف غير صالح واتجاهلناه: ${value}`,
  sharedPhone: 'رقم الهاتف مرتبط بشركة أو جهة اتصال باسم مختلف. راجع هل الرقم مشترك قبل تخطي السجل أو استيراده كشركة مستقلة.',
  sharedPhoneInBatch: 'رقم الهاتف موجود أيضاً في صف آخر داخل نفس عملية الاستيراد باسم شركة مختلفة. راجع هل جهة الاتصال مشتركة قبل استيراد الشركتين بشكل منفصل.',
  tooManyRows: 'الملف فيه صفوف أكتر من الحد المسموح في الاستيراد الواحد، وهو 50,000 صف.',
  tooLarge: 'الملف أكبر من الحد المسموح، وهو 25 ميجا.',
  pasteTooLarge: 'النص الملصق أكبر من الحد المسموح، وهو 5 ميجا.',
  pasteUnreadable: 'ملقيناش أعمدة وصفوف في النص الملصق. الصق صف العناوين مع البيانات.',
  unsupported: 'صيغة الملف غير مدعومة. المسموح: xlsx أو xls أو csv.',
  notSpreadsheet: 'الملف ده مش جدول بيانات.',
};

export function importCopy(locale: string) {
  return locale === 'ar' ? ar : en;
}

/**
 * The analysis writes its findings in English, because they are also stored with each import row.
 * This says the same finding in the reader's language; a text it does not know is shown as it is.
 */
export function importIssueText(message: string, locale: string): string {
  const copy = importCopy(locale);
  if (message === 'Missing company name') return copy.missingName;
  const value = /"(.*)"/.exec(message)?.[1] ?? '';
  if (message.startsWith('Invalid phone format')) return copy.invalidPhone(value);
  if (message.startsWith('Egyptian phone number too short')) return copy.shortPhone(value);
  if (message.startsWith('Saudi phone number length invalid')) return copy.saudiPhone(value);
  if (message.startsWith('Invalid room count')) return copy.roomCount(value);
  if (message.startsWith('Phone number matches a differently named company/contact')) return copy.sharedPhone;
  if (message.startsWith('Phone number is also present on another row in this import')) return copy.sharedPhoneInBatch;
  return message;
}

/** The limits a file can break before anything is saved, in the reader's language. */
export function importErrorText(error: unknown, locale: 'ar' | 'en'): string {
  const copy = importCopy(locale);
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith('This import contains')) return copy.tooManyRows;
  if (message.includes('25 MB')) return copy.tooLarge;
  if (message.includes('5 MB')) return copy.pasteTooLarge;
  if (message.startsWith('Could not detect table columns') || message.startsWith('Pasted table text is empty')) {
    return copy.pasteUnreadable;
  }
  if (message.startsWith('صيغة الملف غير مدعومة')) return copy.unsupported;
  if (message.startsWith('نوع الملف لا يطابق')) return copy.notSpreadsheet;
  return formatAppError(error, locale);
}

/** A batch whose tab was closed never reports an end, so after this long it is taken as abandoned. */
const ABANDONED_AFTER_MS = 2 * 60 * 60 * 1000;

/**
 * Whether the history offers the undo.
 *
 * An import that failed or was cancelled part-way has already saved companies, so it needs the
 * undo as much as a completed one. A failed batch always offers it: when the connection dropped on
 * a write, the counts can be lower than what was really saved.
 */
export function canUndoBatch(batch: ImportBatch, now = Date.now()): boolean {
  if (batch.status === 'completed' || batch.status === 'failed') return true;
  if (batch.status === 'cancelled') return batch.createdCount + batch.updatedCount > 0;
  if (batch.status === 'processing') {
    return batch.createdAt !== null && now - batch.createdAt.getTime() > ABANDONED_AFTER_MS;
  }
  return false;
}
