import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';

const cookieValue = vi.hoisted(() => ({
  locale: undefined as string | undefined,
  theme: undefined as string | undefined,
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = name === 'locale' ? cookieValue.locale : name === 'aqar_theme' ? cookieValue.theme : undefined;
      return value ? { value } : undefined;
    },
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ authReady: true, user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  createAuthRuntime: () => ({ auth: {}, googleProvider: {}, isConfigured: false }),
}));
vi.mock('@aqar/auth/login-screen', () => ({
  LoginScreen: () => <h1>sign in</h1>,
}));

function getProvidersInitialLocale(element: ReactElement<{ children: ReactNode }>) {
  const body = Children.toArray(element.props.children).find(
    (child) => isValidElement<{ children?: ReactNode }>(child) && child.type === 'body',
  );
  if (!isValidElement<{ children?: ReactNode }>(body)) {
    throw new Error('RootLayout did not render a body element');
  }

  const providers = Children.only(body.props.children);
  if (!isValidElement<{ initialLocale: string }>(providers)) {
    throw new Error('RootLayout did not render Providers inside body');
  }
  return providers.props.initialLocale;
}

const { default: RootLayout } = await import('./layout');
const { default: CrmSalesHomePage } = await import('./(app)/page');

// Unmount after each test: work the shell scheduled must not run once the test's window is gone.
afterEach(cleanup);

describe('the app shell', () => {
  beforeEach(() => {
    cookieValue.locale = undefined;
    cookieValue.theme = undefined;
  });

  it('renders Arabic RTL when no locale cookie is set', async () => {
    const element = await RootLayout({ children: <div /> });
    expect(element.props.lang).toBe('ar');
    expect(element.props.dir).toBe('rtl');
    expect(getProvidersInitialLocale(element)).toBe('ar');
  });

  it('renders English LTR when the locale cookie says en', async () => {
    cookieValue.locale = 'en';
    const element = await RootLayout({ children: <div /> });
    expect(element.props.lang).toBe('en');
    expect(element.props.dir).toBe('ltr');
    expect(getProvidersInitialLocale(element)).toBe('en');
  });

  it('puts the saved theme on <html>, dark unless the cookie says light', async () => {
    // The apps once rendered the light palette because nothing put the class on the document, while
    // the product opens dark.
    const dark = await RootLayout({ children: <div /> });
    expect(dark.props.className).toBe('dark');

    cookieValue.theme = 'light';
    const light = await RootLayout({ children: <div /> });
    expect(light.props.className).toBeUndefined();
  });

  it('renders the dashboard gate, falling back to sign-in when signed out', async () => {
    render(<CrmSalesHomePage />);
    expect(await screen.findByText('sign in')).toBeTruthy();
  });
});
