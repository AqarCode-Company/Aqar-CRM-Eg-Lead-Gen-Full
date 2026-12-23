/**
 * Refusals the social screens can show, in the owner's language.
 *
 * The server answers a refusal with a short `code` and an English sentence for the logs. The screen
 * turns the code into an Arabic sentence; a code nobody translated falls back to the server's own
 * words rather than showing the owner a dotted key. Same rule as the assistant card: codes on the
 * server, Arabic on the screen, English only in the logs.
 */

/** Every code the social account and OAuth routes can answer with. */
export const SOCIAL_ERROR_CODES = [
  'bad_platform',
  'no_company',
  'not_found',
  'no_id',
  'no_encryption_key',
  'no_token',
  'no_external_id',
  'graph_unreachable',
  'token_refused',
  'not_connected',
  'token_unreadable',
  'oauth_not_configured',
  'no_app_url',
  'no_app_secret',
  'bad_state',
  'code_refused',
  'no_pages',
  'meta_error',
  'oauth_cancelled',
  'missing',
  'ads_not_enabled',
  'graph_failed',
  'bad_request',
  'not_approved',
  'no_posts',
  'not_scheduled',
  'publish_failed',
  'no_draft',
  'window_closed',
  'template_not_approved',
  'no_channel_account',
  'no_waba',
  'graph_error',
] as const;

export type SocialErrorCode = (typeof SOCIAL_ERROR_CODES)[number];

const KNOWN: ReadonlySet<string> = new Set<string>(SOCIAL_ERROR_CODES);

/** The code a thrown refusal carries, when it carries one. */
export function socialErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code ? code : null;
}

/**
 * What to show the owner for a refusal: the Arabic sentence for a code we know, the server's own
 * message for anything else, and a plain "try again" when there is neither.
 */
export function socialErrorText(t: (path: string) => string, error: unknown): string {
  const code = socialErrorCode(error);
  if (code && KNOWN.has(code)) {
    const key = `social.errors.${code}`;
    const text = t(key);
    if (text && text !== key) return text;
  }
  const message = error instanceof Error ? error.message : '';
  // A raw message is only shown when it is already Arabic; an English exception or provider string is
  // never printed to him. Codes carry the meaning, the sentence comes from the dictionary.
  if (message && /[\u0600-\u06FF]/.test(message)) return message;
  return t('social.errors.generic');
}
