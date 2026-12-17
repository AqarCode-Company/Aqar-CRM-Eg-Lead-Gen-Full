export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'AUTHORIZATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT_ERROR'
  | 'RATE_LIMIT_ERROR'
  | 'DATABASE_ERROR'
  | 'IMPORT_ERROR'
  | 'EXTERNAL_ERROR';

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly messageAr: string;
  public readonly messageEn: string;
  public readonly field?: string;

  constructor(
    code: AppErrorCode,
    messageAr: string,
    messageEn: string,
    field?: string,
  ) {
    super(messageEn);
    this.name = 'AppError';
    this.code = code;
    this.messageAr = messageAr;
    this.messageEn = messageEn;
    this.field = field;
  }

  getLocalized(locale: 'ar' | 'en'): string {
    return locale === 'ar' ? this.messageAr : this.messageEn;
  }
}

export class ValidationAppError extends AppError {
  constructor(messageAr: string, messageEn: string, field?: string) {
    super('VALIDATION_ERROR', messageAr, messageEn, field);
  }
}

export class ConflictAppError extends AppError {
  constructor(messageAr: string, messageEn: string, field?: string) {
    super('CONFLICT_ERROR', messageAr, messageEn, field);
  }
}

export class NotFoundAppError extends AppError {
  constructor(messageAr: string, messageEn: string) {
    super('NOT_FOUND', messageAr, messageEn);
  }
}

function isJsonPayload(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
}

export function formatAppError(err: unknown, locale: 'ar' | 'en'): string {
  if (err instanceof AppError) {
    return err.getLocalized(locale);
  }
  if (err instanceof Error) {
    if (isJsonPayload(err.message)) {
      if (err.message.includes('operationType')) {
        return locale === 'ar'
          ? 'تم رفض العملية بسبب صلاحيات قاعدة البيانات أو تحقق البيانات.'
          : 'Operation rejected by Firestore security or validation rules.';
      }
      // A raw payload from the API is not something a person can act on, and printing it in
      // the interface puts a JSON dump in front of the user. The console keeps the detail.
      if (typeof console !== 'undefined') {
        console.error('Request failed with a payload:', err.message);
      }
      return locale === 'ar'
        ? 'تعذّر إكمال العملية. حاول مرة أخرى، وإن تكرر الخطأ فأبلغ عنه.'
        : 'The operation could not be completed. Try again, and report it if it keeps happening.';
    }
    return err.message;
  }
  return locale === 'ar' ? 'حدث خطأ غير متوقع' : 'An unexpected error occurred';
}
