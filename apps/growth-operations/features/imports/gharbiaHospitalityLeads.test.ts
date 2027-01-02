import { describe, expect, it } from 'vitest';
import { GHARBIA_HOSPITALITY_LEADS_TSV } from './gharbiaHospitalityLeads';

describe('the Gharbia hospitality verification contract', () => {
  it('does not mark a row verified without a published phone and source reference', () => {
    const lines = GHARBIA_HOSPITALITY_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headers = lines[0]?.split('\t') ?? [];
    const phoneIndex = headers.indexOf('التليفون');
    const mobileIndex = headers.indexOf('الموبايل/واتساب');
    const sourceIndex = headers.indexOf('المصدر');
    const statusIndex = headers.indexOf('حالة التوثيق');

    expect([phoneIndex, mobileIndex, sourceIndex, statusIndex].every((index) => index >= 0)).toBe(true);

    const invalidVerifiedRows = lines.slice(1).filter((line) => {
      const columns = line.split('\t');
      if (columns[statusIndex] !== 'verified') return false;
      const hasPublishedPhone = [columns[phoneIndex], columns[mobileIndex]].some(
        (value) => /\\d{7,}/.test(value ?? '') && value !== 'مفيش رقم منشور',
      );
      const hasSourceUrl = /https?:\\/\\//.test(columns[sourceIndex] ?? '');
      return !hasPublishedPhone || !hasSourceUrl;
    });

    expect(invalidVerifiedRows).toEqual([]);
  });
});
