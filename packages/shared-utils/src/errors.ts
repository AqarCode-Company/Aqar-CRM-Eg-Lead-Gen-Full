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


/**
 * What the wrapped service error actually was. The payload carries the original message, so the cause
 * is read from there rather than assumed from the fact that a payload exists.
 */
function payloadCause(message: string): 'timeout' | 'permission' | 'other' {
  let inner = message;
  try {
    const parsed = JSON.parse(message) as { error?: unknown };
    if (typeof parsed.error === 'string') inner = parsed.error;
  } catch {
    // keep the raw text
  }
  const text = inner.toLowerCase();
  if (text.includes('abort') || text.includes('timeout') || text.includes('timed out') || text.includes('econnreset')) {
    return 'timeout';
  }
  if (
    text.includes('42501') ||
    text.includes('permission') ||
    text.includes('denied') ||
    text.includes('insufficient privilege') ||
    text.includes('row-level security') ||
    text.includes('unauthorized') ||
    text.includes('forbidden') ||
    text.includes('403')
  ) {
    return 'permission';
  }
  return 'other';
}

/**
 * A service failure wrapped by `handleFirestoreError` carries the log payload on the error itself, so
 * the sentence the owner sees is written from the same facts the console got. The payload text is what
 * the branches below read, whether it arrived as the error's message (the older shape) or as a
 * property (the current one).
 */
function formatPayloadText(payloadText: string, locale: 'ar' | 'en'): string {
  if (payloadText.includes('operationType')) {
    // Every service failure is wrapped in this payload, so the payload alone says nothing about the
    // cause. Read what actually failed: a permission refusal, a request that ran out of time, or
    // something else. Telling the owner his database permissions were refused when the request was
    // simply slow sends him looking in the wrong place.
    const cause = payloadCause(payloadText);
    if (cause === 'timeout') {
      return locale === 'ar'
        ? 'الطلب اتأخر وماكملش. جرّب تاني.'
        : 'The request took too long and did not finish. Try again.';
    }
    if (cause === 'permission') {
      return locale === 'ar'
        ? 'تم رفض العملية بسبب صلاحيات قاعدة البيانات أو تحقق البيانات.'
        : 'Operation rejected by Firestore security or validation rules.';
    }
  }
  // A raw payload from the API is not something a person can act on, and printing it in
  // the interface puts a JSON dump in front of the user. The console keeps the detail.
  if (typeof console !== 'undefined') {
    console.error('Request failed with a payload:', payloadText);
  }
  return locale === 'ar'
    ? 'تعذّر إكمال العملية. حاول مرة أخرى، وإن تكرر الخطأ فأبلغ عنه.'
    : 'The operation could not be completed. Try again, and report it if it keeps happening.';
}

export function formatAppError(err: unknown, locale: 'ar' | 'en', fallback?: string): string {
  if (err instanceof AppError) {
    return err.getLocalized(locale);
  }
  // A refusal the server names by code is said in the owner's language, not shown as the log line.
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  if (code === 'DEMO_READ_ONLY') {
    return locale === 'ar'
      ? 'دي مساحة تجريبية للعرض بس، مفيش تعديل فيها. كل التبويبات بتتقري عادي.'
      : 'This is a demo workspace: it can be read but not changed.';
  }
  if (err instanceof Error) {
    const carried = (err as { payload?: unknown }).payload;
    if (carried && typeof carried === 'object') {
      return formatPayloadText(JSON.stringify(carried), locale);
    }
    if (isJsonPayload(err.message)) {
      return formatPayloadText(err.message, locale);
    }
    return err.message;
  }
  if (fallback) return fallback;
  return locale === 'ar' ? 'حدث خطأ غير متوقع' : 'An unexpected error occurred';
}
