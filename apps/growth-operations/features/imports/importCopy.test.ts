import { describe, expect, it } from 'vitest';
import type { ImportBatch } from '../crm/types';
import { canUndoBatch, importErrorText, importIssueText } from './importCopy';

const batch = (patch: Partial<ImportBatch>) => ({ status: 'completed', createdCount: 0, updatedCount: 0, createdAt: new Date(0), ...patch }) as ImportBatch;

describe('which imports can be undone', () => {
  it('offers it wherever rows may have been saved', () => {
    expect(canUndoBatch(batch({ status: 'completed' }))).toBe(true);
    expect(canUndoBatch(batch({ status: 'failed' }))).toBe(true);
    expect(canUndoBatch(batch({ status: 'cancelled', createdCount: 100 }))).toBe(true);
    expect(canUndoBatch(batch({ status: 'cancelled' }))).toBe(false);
    expect(canUndoBatch(batch({ status: 'undone', createdCount: 100 }))).toBe(false);
  });

  it('leaves a running import alone until it is clearly abandoned', () => {
    const hour = 60 * 60 * 1000;
    expect(canUndoBatch(batch({ status: 'processing' }), hour)).toBe(false);
    expect(canUndoBatch(batch({ status: 'processing' }), 3 * hour)).toBe(true);
  });
});

it('says findings and limits in Arabic, keeping the value from the file', () => {
  expect(importIssueText('Invalid phone format: "12ab"', 'ar')).toBe('رقم التليفون غير صالح: 12ab');
  expect(importIssueText('Missing company name', 'ar')).toBe('اسم الشركة ناقص');
  expect(importIssueText('Phone number matches a differently named company/contact; confirm whether the contact is shared before skipping or inserting as a separate company.', 'ar')).toContain('الرقم مشترك');
  expect(importIssueText('Phone number is also present on another row in this import with a different company name; confirm whether the contact is shared before importing separately.', 'ar')).toContain('نفس عملية الاستيراد');
  expect(importErrorText(new Error('Pasted table data is larger than the 5 MB limit.'), 'ar')).toContain('5 ميجا');
  expect(importErrorText(new Error('The selected file is larger than the 25 MB import limit.'), 'ar')).toContain('25 ميجا');
});
