import { describe, expect, it } from 'vitest';
import { formatAppError } from './errors';

const payload = (body: Record<string, unknown>) => new Error(JSON.stringify(body));

describe('formatAppError', () => {
  it('keeps a plain message', () => {
    expect(formatAppError(new Error('الاسم مطلوب'), 'ar')).toBe('الاسم مطلوب');
  });

  it('turns a rules rejection into a sentence', () => {
    const err = payload({ error: 'denied', operationType: 'write', path: 'workspaces/x' });
    expect(formatAppError(err, 'ar')).toContain('تم رفض العملية');
    expect(formatAppError(err, 'en')).toContain('Operation rejected');
  });

  it('never prints a raw JSON payload in the interface', () => {
    const err = payload({ error: "Cannot read properties of undefined (reading 'seededVersion')" });
    const ar = formatAppError(err, 'ar');
    const en = formatAppError(err, 'en');
    expect(ar).not.toContain('{');
    expect(en).not.toContain('{');
    expect(en).toContain('could not be completed');
  });

  it('treats a JSON-looking message that does not parse as plain text', () => {
    expect(formatAppError(new Error('{not json'), 'en')).toBe('{not json');
  });

  it('falls back for a non-error value', () => {
    expect(formatAppError('boom', 'en')).toBe('An unexpected error occurred');
  });
});
