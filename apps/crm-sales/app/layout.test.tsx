import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cookieValue = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (name === 'locale' && cookieValue.value ? { value: cookieValue.value } : undefined) }),
}));

const { default: RootLayout } = await import('./layout');
const { default: CrmSalesHomePage } = await import('./(workspace)/page');

describe('the app shell', () => {
  beforeEach(() => {
    cookieValue.value = undefined;
  });

  it('renders Arabic RTL when no locale cookie is set', async () => {
    const element = await RootLayout({ children: null });
    expect(element.props.lang).toBe('ar');
    expect(element.props.dir).toBe('rtl');
  });

  it('renders English LTR when the locale cookie says en', async () => {
    cookieValue.value = 'en';
    const element = await RootLayout({ children: null });
    expect(element.props.lang).toBe('en');
    expect(element.props.dir).toBe('ltr');
  });

  it('renders the foundation page', () => {
    render(<CrmSalesHomePage />);
    expect(screen.getByRole('heading', { name: 'AqarCode CRM' })).toBeTruthy();
  });
});
