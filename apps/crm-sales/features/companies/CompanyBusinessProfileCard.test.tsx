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
