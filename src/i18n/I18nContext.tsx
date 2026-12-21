/**
 * Transitional re-export: the implementation moved to `@aqar/i18n`.
 *
 * Every current consumer still imports this path, so the move is behaviour-neutral. Delete this
 * file and update the imports once the Next.js applications consume the package directly.
 */
export { I18nProvider, useI18n, useOptionalI18n, type Locale } from '@aqar/i18n';
