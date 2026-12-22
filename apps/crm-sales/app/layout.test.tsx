import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const cookieValue = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (name === 'locale' && cookieValue.value ? { value: cookieValue.value } : undefined) }),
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
    cookieValue.value = undefined;
  });

  it('renders Arabic RTL when no locale cookie is set', async () => {
    const element = await RootLayout({ children: <div /> });
    expect(element.props.lang).toBe('ar');
    expect(element.props.dir).toBe('rtl');
    expect(element.props.children.props.children.props.initialLocale).toBe('ar');
  });

  it('renders English LTR when the locale cookie says en', async () => {
    cookieValue.value = 'en';
    const element = await RootLayout({ children: <div /> });
    expect(element.props.lang).toBe('en');
    expect(element.props.dir).toBe('ltr');
    expect(element.props.children.props.children.props.initialLocale).toBe('en');
  });

  it('renders the dashboard gate, falling back to sign-in when signed out', async () => {
    render(<CrmSalesHomePage />);
    expect(await screen.findByText('sign in')).toBeTruthy();
  });
});
