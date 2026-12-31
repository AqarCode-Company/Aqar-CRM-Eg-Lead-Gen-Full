/** Cross-application helpers with no React, environment or domain dependency. */
export { cn } from './cn';
export { bareDomain, decodeUrlText, hasPercentEncoding, usableUrl } from './urls';
export {
  buildSearchText,
  buildSearchTokens,
  matchesNormalizedQuery,
  normalizeArabicText,
  normalizeDigits,
} from './normalization';
export { buildTelUrl, buildWhatsAppUrl, extractPhoneCandidates, normalizePhoneNumber } from './phone';
export {
  AppError,
  ConflictAppError,
  NotFoundAppError,
  ValidationAppError,
  formatAppError,
} from './errors';
export type { AppErrorCode } from './errors';
export {
  createAbortableRequestController,
  createRequestSequenceGuard,
} from './requestSequence';
export type { AbortableRequestController, RequestSequenceGuard } from './requestSequence';
export { capabilityLabel, competitorLabel, humanizeKey } from './competitorLabels';
export { filterSelectOptions, selectOptionMatches } from './selectFilter';
export type { SelectFilterable } from './selectFilter';
export { appHealthResponse } from './health';
export type { AppHealth } from './health';

export { validateWritableLocation } from './writableLocation';
