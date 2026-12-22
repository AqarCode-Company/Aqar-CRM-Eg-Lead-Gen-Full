// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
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

describe('server and browser agree on the first paint', () => {
  it('hydrates a saved English preference without a mismatch when the server had no locale', async () => {
    localStorage.setItem('aqarcode_crm_locale', 'en');
    const tree = (
      <I18nProvider>
        <Probe />
      </I18nProvider>
    );

    // The server cannot see localStorage, so render the HTML the way it would.
    const storage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { configurable: true, value: undefined });
    let serverHtml = '';
    try {
      serverHtml = renderToString(tree);
    } finally {
      if (storage) Object.defineProperty(window, 'localStorage', storage);
    }
    expect(serverHtml).toContain('ar:rtl');

    const container = document.createElement('div');
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    // A hydration mismatch is a recoverable error: React throws the server's HTML away and
    // re-renders, so the only reliable place to see it is the root's own callback.
    const recoverable: string[] = [];
    await act(async () => {
      hydrateRoot(container, tree, {
        onRecoverableError: (error) => {
          recoverable.push(String(error));
        },
      });
    });

    expect(recoverable.filter((line) => /hydrat|did not match/i.test(line))).toEqual([]);

    // The saved preference still applies, one paint later, and is published to the cookie.
    await waitFor(() => expect(container.textContent).toContain('en:ltr'));
    expect(document.cookie).toContain('locale=en');
    container.remove();
  });
});
