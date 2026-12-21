// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.cookie = 'locale=; Max-Age=0; path=/';
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('lang');
});
import { I18nProvider, useI18n } from './index';

function Probe() {
  const { locale, dir, setLocale } = useI18n();
  return (
    <div>
      <p>{`${locale}:${dir}`}</p>
      <button type="button" onClick={() => setLocale('en')}>
        switch
      </button>
    </div>
  );
}

describe('locale direction', () => {
  it('starts Arabic RTL and switches to English LTR, on the document too', () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('ar:rtl')).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');

    act(() => screen.getByRole('button', { name: 'switch' }).click());

    expect(screen.getByText('en:ltr')).toBeTruthy();
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
    expect(document.cookie).toContain('locale=en');
  });
});

describe('server locale hydration', () => {
  it('uses the server cookie locale before localStorage and keeps the cookie in sync', () => {
    localStorage.setItem('aqarcode_crm_locale', 'ar');
    render(
      <I18nProvider initialLocale="en">
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('en:ltr')).toBeTruthy();
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.cookie).toContain('locale=en');
  });
});
