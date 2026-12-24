import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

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

const { default: RootLayout } = await import('./layout');
const { default: CrmSalesHomePage } = await import('./(app)/page');

describe('the app shell', () => {
  beforeEach(() => {
    cookieValue.locale = undefined;
    cookieValue.theme = undefined;
  });

  it('renders Arabic RTL when no locale cookie is set', async () => {
    const element = await RootLayout({ children: <div /> });
    expect(element.props.lang).toBe('ar');
    expect(element.props.dir).toBe('rtl');
    expect(element.props.children.props.children.props.initialLocale).toBe('ar');
  });

  it('renders English LTR when the locale cookie says en', async () => {
    cookieValue.locale = 'en';
    const element = await RootLayout({ children: <div /> });
    expect(element.props.lang).toBe('en');
    expect(element.props.dir).toBe('ltr');
    expect(element.props.children.props.children.props.initialLocale).toBe('en');
  });

  it('puts the saved theme on <html>, dark unless the cookie says light', async () => {
    // The apps rendered the light palette because nothing put the class on the document; the
    // legacy app opens dark, so a header that matched in markup still looked like another product.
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
