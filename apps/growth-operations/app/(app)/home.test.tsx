// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';

/**
 * The front page talks to the customer, not about the stack.
 *
 * The view is tested on its own: whether anyone may see it at all is the gate's test, next to it.
 *
 * It shipped as a scaffold card reading "Growth & Operations", "Campaigns, social, channels,
 * automation and analytics foundation" and "Next.js App Router · pnpm workspace · shared packages"
 * - the repository's own vocabulary, in English, inside a document that is `lang="ar" dir="rtl"`.
 * A copy change has no rendered behaviour to assert, but it does have this one: none of those
 * words may come back.
 */
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

const { GrowthHomeView } = await import('../../features/home/HomeView');

/** Words that belong to the repository rather than to the product. */
const BUILD_VOCABULARY = ['pnpm', 'Next.js', 'App Router', 'foundation', 'scaffold', 'monorepo'];

const renderHome = () =>
  render(
    <I18nProvider initialLocale="en">
      <GrowthHomeView />
    </I18nProvider>,
  );

afterEach(cleanup);

describe('the Growth & Operations home', () => {
  it('renders none of the build vocabulary the scaffold used', () => {
    const { container } = renderHome();
    const text = (container.textContent ?? '').toLowerCase();

    for (const word of BUILD_VOCABULARY) {
      expect(text).not.toContain(word.toLowerCase());
    }
  });

  it('says what the screen will hold and where to start instead', () => {
    renderHome();

    expect(screen.getByRole('navigation', { name: 'Growth & Operations screens' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Campaigns/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Channel sync/ })).toBeTruthy();
  });
});
