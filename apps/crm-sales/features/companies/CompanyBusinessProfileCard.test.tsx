// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { EMPTY_BUSINESS_PROFILE } from '@aqar/contracts/business-profile';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
import { CompanyBusinessProfileCard } from './CompanyBusinessProfileCard';

beforeEach(() => {
  callApi.mockReset().mockImplementation(async (action: string, body: { profile?: typeof EMPTY_BUSINESS_PROFILE }) =>
    action === 'company-business-profile-get' ? { profile: EMPTY_BUSINESS_PROFILE } :
      action === 'company-business-coverage' ? { requirements: [], links: [], systems: [] } :
      { profile: { ...body.profile, version: 1 } });
});
afterEach(cleanup);

it('adds editable hostel prompts and saves the resulting profile', async () => {
  render(<I18nProvider initialLocale="en"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Industry discovery template' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Hostel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add suggested functionality' }));
  expect((screen.getByLabelText('Required functionality') as HTMLTextAreaElement).value).toContain('Bed availability');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(callApi).toHaveBeenCalledWith('company-business-profile-save', {
    companyId: 'c1', profile: expect.objectContaining({ functionality: expect.arrayContaining(['Bed availability']) }),
  }));
  expect(await screen.findByText('Profile saved.')).toBeTruthy();
});

it('shows Arabic discovery prompts and preserves the draft after a failed save', async () => {
  callApi.mockImplementation(async (action: string) => {
    if (action === 'company-business-profile-get') return { profile: EMPTY_BUSINESS_PROFILE };
    if (action === 'company-business-coverage') return { requirements: [], links: [], systems: [] };
    throw new Error('Save failed');
  });
  render(<I18nProvider initialLocale="ar"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'تعديل الملف' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'قالب اقتراحات المجال' }));
  fireEvent.click(await screen.findByRole('option', { name: 'هوستل' }));
  fireEvent.click(screen.getByRole('button', { name: 'أضف الوظائف المقترحة' }));
  fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
  await screen.findByRole('alert');
  expect((screen.getByLabelText('الوظائف المطلوبة') as HTMLTextAreaElement).value).toContain('توافر الأسرّة');
});

it('saves a reviewed requirement-to-system link', async () => {
  callApi.mockImplementation(async (action: string, body: { profile?: typeof EMPTY_BUSINESS_PROFILE }) => {
    if (action === 'company-business-profile-get') return { profile: EMPTY_BUSINESS_PROFILE };
    if (action === 'company-business-coverage') return { requirements: [], links: [], systems: [
      { id: 'booking', nameEn: 'Booking system', nameAr: 'نظام الحجز', stance: 'build', service: null },
    ] };
    return { profile: { ...body.profile, version: 1 } };
  });
  render(<I18nProvider initialLocale="en"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
  fireEvent.change(screen.getByLabelText('Required functionality'), { target: { value: 'Direct booking' } });
  fireEvent.click(await screen.findByRole('combobox', { name: 'Direct booking' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Booking system' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(callApi).toHaveBeenCalledWith('company-business-profile-save', {
    companyId: 'c1', profile: expect.objectContaining({
      requirementLinks: [{ requirement: 'Direct booking', systemId: 'booking' }],
    }),
  }));
});

it('saves partial hospitality observations without creating confirmed requirements', async () => {
  render(<I18nProvider initialLocale="en"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add hospitality discovery' }));
  fireEvent.change(screen.getByLabelText('Rooms'), { target: { value: '42' } });
  fireEvent.change(screen.getByLabelText('Reported operational problems'), { target: { value: 'Manual reservations' } });
  expect(screen.getByText('2 of 11 fields recorded. Partial profiles can be saved.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(callApi).toHaveBeenCalledWith('company-business-profile-save', {
    companyId: 'c1', profile: expect.objectContaining({
      hospitalityDiscovery: expect.objectContaining({ rooms: 42, operationalProblems: 'Manual reservations' }),
      functionality: [], integrations: [],
    }),
  }));
  expect(await screen.findByText('Manual reservations')).toBeTruthy();
});

it('shows the hospitality fields in Arabic', async () => {
  render(<I18nProvider initialLocale="ar"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'تعديل الملف' }));
  fireEvent.click(screen.getByRole('button', { name: 'أضف اكتشاف الضيافة' }));
  expect(screen.getByLabelText('الغرف')).toBeTruthy();
  expect(screen.getByText('تم تسجيل 0 من 11 حقول. يمكن حفظ ملف غير مكتمل.')).toBeTruthy();
});

it('shows saved requirement links outside edit mode', async () => {
  callApi.mockImplementation(async (action: string) => {
    if (action === 'company-business-profile-get') return { profile: {
      ...EMPTY_BUSINESS_PROFILE, version: 1, functionality: ['Direct booking'],
      requirementLinks: [{ requirement: 'Direct booking', systemId: 'booking' }],
    } };
    return { requirements: ['Direct booking'], links: [], systems: [
      { id: 'booking', nameEn: 'Booking system', nameAr: 'نظام الحجز', stance: 'build', service: null },
    ] };
  });
  render(<I18nProvider initialLocale="en"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  expect(await screen.findByText('Booking system')).toBeTruthy();
  expect(screen.getAllByText('Direct booking').length).toBeGreaterThan(0);
});

it('shows saved requirement links in Arabic', async () => {
  callApi.mockImplementation(async (action: string) => {
    if (action === 'company-business-profile-get') return { profile: {
      ...EMPTY_BUSINESS_PROFILE, version: 1,
      requirementLinks: [{ requirement: 'الحجز المباشر', systemId: 'booking' }],
    } };
    return { requirements: [], links: [], systems: [
      { id: 'booking', nameEn: 'Booking system', nameAr: 'نظام الحجز', stance: 'build', service: null },
    ] };
  });
  render(<I18nProvider initialLocale="ar"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  expect(await screen.findByRole('region', { name: 'روابط المتطلبات' })).toBeTruthy();
  expect(await screen.findByText('نظام الحجز')).toBeTruthy();
  expect(screen.getByText('الحجز المباشر')).toBeTruthy();
});

it('offers retry when linked-system coverage cannot be loaded', async () => {
  let coverageAttempts = 0;
  callApi.mockImplementation(async (action: string) => {
    if (action === 'company-business-profile-get') return { profile: {
      ...EMPTY_BUSINESS_PROFILE, version: 1,
      requirementLinks: [{ requirement: 'Direct booking', systemId: 'booking' }],
    } };
    if (++coverageAttempts === 1) throw new Error('offline');
    return { requirements: [], links: [], systems: [
      { id: 'booking', nameEn: 'Booking system', nameAr: 'نظام الحجز', stance: 'build', service: null },
    ] };
  });
  render(<I18nProvider initialLocale="en"><CompanyBusinessProfileCard companyId="c1" /></I18nProvider>);
  expect((await screen.findByRole('alert')).textContent).toContain('Linked systems could not be loaded.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Booking system')).toBeTruthy();
  expect(coverageAttempts).toBe(2);
});
