// @vitest-environment jsdom
import { act, cleanup } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useI18n } from '@aqar/i18n';

// The wiring under test is this app's: which locale it hands the provider. The Firebase session and
// the API client are the other packages' business and would need a live project to construct here.
vi.mock('@aqar/auth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  createAuthRuntime: () => ({ auth: {}, googleProvider: null, isConfigured: true }),
}));
vi.mock('@aqar/api-client', () => ({
  configureApiClient: () => {},
  markDataLayerRejection: (error: unknown) => error,
}));

const { Providers } = await import('./providers');

function LocaleProbe() {
  const { locale, dir } = useI18n();
  return <p>{`${locale}:${dir}`}</p>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.cookie = 'locale=; Max-Age=0; path=/';
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('lang');
});

describe('server locale on the first paint', () => {
  it('starts from the locale the server rendered, not from a conflicting saved one', async () => {
    // The cookie said English on the server; this browser has Arabic saved from an earlier visit.
    localStorage.setItem('aqarcode_crm_locale', 'ar');
    const tree = (
      <Providers initialLocale="en">
        <LocaleProbe />
      </Providers>
    );

    // The server cannot read localStorage, so render the HTML the way it would.
    const storage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { configurable: true, value: undefined });
    let serverHtml = '';
    try {
      serverHtml = renderToString(tree);
    } finally {
      if (storage) Object.defineProperty(window, 'localStorage', storage);
    }
    expect(serverHtml).toContain('en:ltr');

    const container = document.createElement('div');
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    const recoverable: string[] = [];
    await act(async () => {
      hydrateRoot(container, tree, {
        onRecoverableError: (error) => recoverable.push(String(error)),
      });
    });

    // No mismatch, and the browser kept the server's locale rather than the saved one.
    expect(recoverable.filter((line) => /hydrat|did not match/i.test(line))).toEqual([]);
    expect(container.textContent).toContain('en:ltr');
    container.remove();
  });
});
