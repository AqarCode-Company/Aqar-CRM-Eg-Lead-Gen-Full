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

describe('a wrapped service failure is reported for what it was', () => {
  const wrap = (inner: string) =>
    new Error(JSON.stringify({ error: inner, operationType: 'list', path: 'workspaces/u/contacts', authInfo: {} }));

  it('says the request took too long when it was aborted, not that permissions were refused', () => {
    const text = formatAppError(wrap('The operation was aborted.'), 'ar');
    expect(text).toContain('اتأخر');
    expect(text).not.toContain('صلاحيات');
  });

  it('keeps the permission wording for a real refusal', () => {
    expect(formatAppError(wrap('new row violates row-level security policy'), 'ar')).toContain('صلاحيات');
    expect(formatAppError(wrap('permission denied for table contacts'), 'en')).toContain('rejected');
  });

  it('falls back to the plain failure message for anything else', () => {
    const text = formatAppError(wrap('column "account_id" does not exist'), 'ar');
    expect(text).toContain('تعذّر إكمال العملية');
  });
});

describe('a refusal the server names by code', () => {
  it('says the demo workspace is read-only instead of showing the log line', () => {
    const err = Object.assign(new Error('This is a demo workspace: it can be read but not changed.'), {
      code: 'DEMO_READ_ONLY',
      status: 403,
    });
    expect(formatAppError(err, 'ar')).toContain('مساحة تجريبية');
    expect(formatAppError(err, 'en')).toContain('demo workspace');
  });
});
