import { describe, expect, it } from 'vitest';
import { projectCompanyName } from './projectLabels';

describe('projectCompanyName', () => {
  const company = { companyNameAr: 'فندق دهب', companyNameEn: 'Dahab Hotel' };

  it('prefers the active locale', () => {
    expect(projectCompanyName(company, 'ar')).toBe('فندق دهب');
    expect(projectCompanyName(company, 'en')).toBe('Dahab Hotel');
  });

  it('falls back to the available locale when the active locale is missing', () => {
    expect(projectCompanyName({ companyNameAr: null, companyNameEn: 'Dahab Hotel' }, 'ar')).toBe('Dahab Hotel');
    expect(projectCompanyName({ companyNameAr: 'فندق دهب', companyNameEn: null }, 'en')).toBe('فندق دهب');
  });

  it('returns null when the company has no display name', () => {
    expect(projectCompanyName({ companyNameAr: null, companyNameEn: null }, 'en')).toBeNull();
  });
});
