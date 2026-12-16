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

export function formatAppError(err: unknown, locale: 'ar' | 'en'): string {
  if (err instanceof AppError) {
    return err.getLocalized(locale);
  }
  if (err instanceof Error) {
    if (err.message.startsWith('{') && err.message.includes('operationType')) {
      return locale === 'ar'
        ? 'تم رفض العملية بسبب صلاحيات قاعدة البيانات أو تحقق البيانات.'
        : 'Operation rejected by Firestore security or validation rules.';
    }
    return err.message;
  }
  return locale === 'ar' ? 'حدث خطأ غير متوقع' : 'An unexpected error occurred';
}
