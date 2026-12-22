import { describe, expect, it } from 'vitest';
import ar from '@aqar/i18n/ar.json';
import en from '@aqar/i18n/en.json';
import { SOCIAL_ERROR_CODES, socialErrorCode, socialErrorText } from './socialErrors';

/** The same lookup the app's `t` does: the path itself when nothing is there. */
function lookup(messages: unknown, path: string): string {
  let cur: unknown = messages;
  for (const part of path.split('.')) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof cur === 'string' ? cur : path;
}

const t = (path: string) => lookup(ar, path);

describe('the social refusal sentences', () => {
  it('has an Arabic sentence for every code the routes can answer with', () => {
    for (const code of SOCIAL_ERROR_CODES) {
      const key = `social.errors.${code}`;
      const arabic = lookup(ar, key);
      expect(arabic, `${key} is missing`).not.toBe(key);
      expect(arabic, `${key} is not Arabic`).toMatch(/[\u0600-\u06FF]/);
      const english = lookup(en, key);
      expect(english, `${key} is missing in en`).not.toBe(key);
    }
  });

  it('says a known refusal in Arabic rather than the server sentence', () => {
    const text = socialErrorText(t, { code: 'no_pages' });
    expect(text).toMatch(/[\u0600-\u06FF]/);
    expect(text).not.toContain('administers');
  });

  it('never shows an English message for a code nobody translated', () => {
    // A code the dictionary does not know is still not a licence to print the provider's English.
    const error = Object.assign(new Error('Something new failed.'), { code: 'brand_new_code' });
    expect(socialErrorText(t, error)).toBe(lookup(ar, 'social.errors.generic'));
  });

  it('still shows a message that is already in Arabic', () => {
    expect(socialErrorText(t, new Error('مفيش حساب متوصل'))).toBe('مفيش حساب متوصل');
  });

  it('falls back to the generic sentence when there is nothing to say', () => {
    expect(socialErrorText(t, {})).toBe(lookup(ar, 'social.errors.generic'));
  });

  it('reads the code off a thrown refusal and ignores anything else', () => {
    expect(socialErrorCode(Object.assign(new Error('x'), { code: 'no_token' }))).toBe('no_token');
    expect(socialErrorCode(new Error('x'))).toBeNull();
    expect(socialErrorCode('x')).toBeNull();
  });
});
