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
export {
  AppError,
  ConflictAppError,
  NotFoundAppError,
  ValidationAppError,
  formatAppError,
} from './errors';
export type { AppErrorCode } from './errors';
export { filterSelectOptions, selectOptionMatches } from './selectFilter';
export type { SelectFilterable } from './selectFilter';
