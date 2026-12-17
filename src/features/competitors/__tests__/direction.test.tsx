// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { I18nProvider, useI18n } from '../../../i18n/I18nContext';
import { ToastProvider } from '../../../components/feedback/ToastContext';

vi.mock('../../../firebase/AuthProvider', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('../../../services/competitorService', () => ({
  listCompetitorsPage: vi.fn().mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 25, hasMore: false }),
  createCompetitor: vi.fn(),
  archiveCompetitor: vi.fn(),
}));

import { CompetitorsView } from '../CompetitorsView';

function SetLocale({ locale }: { locale: 'ar' | 'en' }) {
  const { setLocale } = useI18n();
  useEffect(() => {
    setLocale(locale);
  }, [locale, setLocale]);
  return null;
}

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('lang');
  window.localStorage.clear();
});

describe('direction through the i18n provider', () => {
  it('renders right-to-left in Arabic and left-to-right in English', async () => {
    const { rerender } = render(
      <I18nProvider>
        <ToastProvider>
          <SetLocale locale="ar" />
          <CompetitorsView onOpenCompetitor={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    await waitFor(() => expect(document.documentElement.getAttribute('dir')).toBe('rtl'));
    expect(document.documentElement.getAttribute('lang')).toBe('ar');

    rerender(
      <I18nProvider>
        <ToastProvider>
          <SetLocale locale="en" />
          <CompetitorsView onOpenCompetitor={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    await waitFor(() => expect(document.documentElement.getAttribute('dir')).toBe('ltr'));
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });
});
