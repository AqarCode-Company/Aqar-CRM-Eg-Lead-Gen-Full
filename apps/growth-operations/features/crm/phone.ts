import { normalizeDigits } from '@aqar/shared-utils';

export interface PhoneParseResult {
  raw: string | null;
  e164: string | null;
  isValid: boolean;
  warning: string | null;
}

/**
 * Normalizes phone numbers to E.164 format using country calling code (e.g., +20, +966).
 * Preserves empty values (never fabricates phone numbers) and returns a warning if invalid.
 */
export function normalizePhoneNumber(
  rawInput: string | null | undefined,
  defaultCallingCode = '+20',
): PhoneParseResult {
  if (!rawInput || !rawInput.trim()) {
    return { raw: null, e164: null, isValid: true, warning: null };
  }

  const trimmed = rawInput.trim();
  const latinized = normalizeDigits(trimmed);
  const cleaned = latinized.replace(/[\s\-().]/g, '');

  let candidate = cleaned;

  if (candidate.startsWith('00')) {
    candidate = '+' + candidate.slice(2);
  } else if (!candidate.startsWith('+')) {
    const codeDigits = defaultCallingCode.replace(/^\+/, '');
    if (candidate.startsWith(codeDigits) && candidate.length >= codeDigits.length + 8) {
      candidate = '+' + candidate;
    } else if (candidate.startsWith('0')) {
      candidate = '+' + codeDigits + candidate.slice(1);
    } else {
      candidate = '+' + codeDigits + candidate;
    }
  }

  // E.164 rules: + followed by 8 to 15 digits, first digit non-zero
  const e164Pattern = /^\+[1-9]\d{7,14}$/;
  if (!e164Pattern.test(candidate)) {
    return {
      raw: trimmed,
      e164: null,
      isValid: false,
      warning: `Invalid phone format: "${trimmed}"`,
    };
  }

  // Country-specific sanity checks for Egypt (+20) & Saudi Arabia (+966)
  if (candidate.startsWith('+20') && candidate.length < 11) {
    return {
      raw: trimmed,
      e164: null,
      isValid: false,
      warning: `Egyptian phone number too short: "${trimmed}"`,
    };
  }
  if (candidate.startsWith('+966') && candidate.length !== 13) {
    return {
      raw: trimmed,
      e164: null,
      isValid: false,
      warning: `Saudi phone number length invalid: "${trimmed}"`,
    };
  }

  return {
    raw: trimmed,
    e164: candidate,
    isValid: true,
    warning: null,
  };
}

export function buildWhatsAppUrl(phoneE164: string | null | undefined): string | null {
  if (!phoneE164) return null;
  const digits = phoneE164.replace(/[^\d]/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}`;
}

export function buildTelUrl(phoneE164: string | null | undefined, fallbackPhone?: string | null): string | null {
  const target = phoneE164 || fallbackPhone;
  if (!target) return null;
  return `tel:${target.replace(/\s+/g, '')}`;
}

export interface PhoneExtractionResult {
  primaryRaw: string | null;
  primaryE164: string | null;
  allE164: string[];
  hasWhatsapp: boolean;
  whatsappUrl: string | null;
  warning: string | null;
}

/**
 * Extracts one or more phone numbers from messy spreadsheet cells such as:
 * - "01024165914 (موبايل — واتساب محتمل)"
 * - "01015265611 (واتساب) · 01024265695"
 * - "01001294658 · واتساب: https://wa.me/message/C6TT5B6NMEHAE1"
 */
export function extractPhoneCandidates(
  rawInput: string | null | undefined,
  defaultCallingCode = '+20',
): PhoneExtractionResult {
  if (!rawInput || !rawInput.trim()) {
    return {
      primaryRaw: null,
      primaryE164: null,
      allE164: [],
      hasWhatsapp: false,
      whatsappUrl: null,
      warning: null,
    };
  }

  const trimmed = rawInput.trim();
  const waUrlMatch = trimmed.match(/https?:\/\/wa\.me\/[^\s)]+/i);
  const whatsappUrl = waUrlMatch ? waUrlMatch[0] : null;
  const hasWhatsappText = /واتساب|واتس|whatsapp|wa\.me/i.test(trimmed);

  // Strip full URLs so alphanumeric tokens inside shortlinks aren't misread as numbers
  const withoutUrls = trimmed.replace(/https?:\/\/[^\s)]+/gi, ' ');
  const latinized = normalizeDigits(withoutUrls);

  // Fast path: if the whole input parses cleanly as a single phone number
  const direct = normalizePhoneNumber(trimmed, defaultCallingCode);
  if (direct.isValid && direct.e164) {
    return {
      primaryRaw: (direct.raw ?? trimmed).slice(0, 40),
      primaryE164: direct.e164,
      allE164: [direct.e164],
      hasWhatsapp: hasWhatsappText || Boolean(whatsappUrl),
      whatsappUrl: whatsappUrl ?? (hasWhatsappText ? buildWhatsAppUrl(direct.e164) : null),
      warning: null,
    };
  }

  const matches = latinized.match(/(?:\+|00)?\d[\d\s\-().]{5,18}\d/g) ?? [];
  const validResults: Array<{ raw: string; e164: string }> = [];
  const seenE164 = new Set<string>();

  for (const token of matches) {
    const parsed = normalizePhoneNumber(token, defaultCallingCode);
    if (parsed.isValid && parsed.e164 && !seenE164.has(parsed.e164)) {
      seenE164.add(parsed.e164);
      validResults.push({
        raw: token.trim().slice(0, 40),
        e164: parsed.e164,
      });
    }
  }

  if (validResults.length === 0) {
    return {
      primaryRaw: trimmed.slice(0, 40),
      primaryE164: null,
      allE164: [],
      hasWhatsapp: hasWhatsappText || Boolean(whatsappUrl),
      whatsappUrl,
      warning: direct.warning,
    };
  }

  const primary = validResults[0];
  return {
    primaryRaw: primary?.raw ?? '',
    primaryE164: primary?.e164 ?? null,
    allE164: validResults.map((r) => r.e164),
    hasWhatsapp: hasWhatsappText || Boolean(whatsappUrl),
    whatsappUrl: whatsappUrl ?? (hasWhatsappText && primary ? buildWhatsAppUrl(primary.e164) : null),
    warning: null,
  };
}

