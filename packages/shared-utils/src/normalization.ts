/**
 * Arabic & Multilingual Search Normalization
 * Implements exact spec rules:
 * - أ، إ، آ، ٱ -> ا
 * - ى -> ي
 * - ة -> ه
 * - Remove Arabic diacritics (tashkeel) and tatweel (kashida)
 * - Convert Arabic-Indic (٠-٩) & Eastern Arabic-Indic (۰-۹) digits to Latin digits (0-9)
 * - Lowercase Latin letters and collapse whitespace
 */

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

export function normalizeArabicText(input: string | null | undefined): string {
  if (!input) return '';
  let text = normalizeDigits(input);
  text = text
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(TATWEEL_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
  text = text.toLowerCase();
  text = text.replace(/[^\p{L}\p{N}\s+.-]/gu, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

/**
 * Strips common Arabic definite prefix "ال" from tokens as an additional search token
 * so searching "اقصر", "الاقصر", and "الأقصر" all match seamlessly.
 */
export function buildSearchTokens(parts: Array<string | null | undefined>): string[] {
  const tokenSet = new Set<string>();
  for (const part of parts) {
    const norm = normalizeArabicText(part);
    if (!norm) continue;
    const words = norm.split(' ');
    for (const word of words) {
      if (!word) continue;
      tokenSet.add(word);
      if (word.startsWith('ال') && word.length > 3) {
        tokenSet.add(word.slice(2));
      }
      // Add prefix n-grams (min 2 chars, up to 10) for responsive Firestore array-contains prefix search
      for (let len = 2; len <= Math.min(word.length, 8); len++) {
        tokenSet.add(word.slice(0, len));
      }
      if (word.startsWith('ال') && word.length > 3) {
        const bare = word.slice(2);
        for (let len = 2; len <= Math.min(bare.length, 8); len++) {
          tokenSet.add(bare.slice(0, len));
        }
      }
    }
  }
  return Array.from(tokenSet).slice(0, 60);
}

export function buildSearchText(parts: Array<string | null | undefined>): string {
  const joined = parts
    .map((p) => normalizeArabicText(p))
    .filter(Boolean)
    .join(' ');
  const trimmed = joined.slice(0, 1200).trim();
  return trimmed || 'company';
}

export function matchesNormalizedQuery(haystack: string, query: string): boolean {
  const normQuery = normalizeArabicText(query);
  if (!normQuery) return true;
  const normHaystack = normalizeArabicText(haystack);
  if (normHaystack.includes(normQuery)) return true;

  const queryWords = normQuery.split(' ').filter(Boolean);
  return queryWords.every((qw) => {
    if (normHaystack.includes(qw)) return true;
    const bareQw = qw.startsWith('ال') && qw.length > 3 ? qw.slice(2) : qw;
    if (normHaystack.includes(bareQw)) return true;
    return false;
  });
}
