// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ShellNotifications } from './ShellNotifications';
import { useTheme } from './useTheme';

afterEach(cleanup);

const DICTIONARY = JSON.parse(readFileSync(join(process.cwd(), 'packages/i18n/src/ar.json'), 'utf8'));
function label(path: string): string {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], DICTIONARY) as string;
}

/**
 * The two things the review asked for.
 *
 * The theme answered "dark" on the server whatever the cookie said, so a light request rendered one
 * label on the server and flipped it on the first client render. And the reminders panel was a
 * dialog in name only: focus never went in, Tab walked out of it, and closing left focus wherever
 * the tab had wandered.
 */
describe('the theme the server renders', () => {
  function Probe() {
    const { theme } = useTheme('light');
    return <span>{theme}</span>;
  }

  it('takes the theme the request carried instead of a hard-coded dark', () => {
    // The server snapshot is what the first HTML says. The layout puts the cookie's theme on <html>
    // and hands the same value to the shell, so this has to answer light for a light request.
    expect(renderToString(<Probe />)).toBe('<span>light</span>');
  });
});

describe('the reminders panel behaves like the popover it is', () => {
  const snapshot = { overdueCount: 1, dueTodayCount: 0, upcomingCount: 0, items: [] };

  function renderPanel() {
    return render(
      <I18nProvider initialLocale="ar">
        <ShellNotifications snapshot={snapshot} loading={false} error={false} onViewAll={() => {}} />
      </I18nProvider>,
    );
  }

  it('does not move focus when it opens, because it is not a dialog', async () => {
    const { container } = renderPanel();
    const bell = container.querySelector<HTMLElement>('[data-shell-control="notifications"]') as HTMLElement;
    bell.focus();
    fireEvent.click(bell);
    const panel = await screen.findByRole('region');
    expect(panel.getAttribute('role')).toBe('region');
    expect(document.activeElement).toBe(bell);
  });

  it('tracks its state on the trigger, which is what tells a reader it is open', async () => {
    const { container } = renderPanel();
    const bell = container.querySelector<HTMLElement>('[data-shell-control="notifications"]') as HTMLElement;
    expect(bell.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bell);
    await screen.findByRole('region');
    expect(bell.getAttribute('aria-expanded')).toBe('true');
    expect(bell.getAttribute('aria-controls')).toBe('crm-notifications-panel');
  });

  it('closes on Escape and puts focus back on the bell', async () => {
    const { container } = renderPanel();
    const bell = container.querySelector<HTMLElement>('[data-shell-control="notifications"]') as HTMLElement;
    fireEvent.click(bell);
    await screen.findByRole('region');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
    expect(document.activeElement).toBe(bell);
  });

  it('closes on a click outside, and stays open on a click inside', async () => {
    const { container } = renderPanel();
    fireEvent.click(container.querySelector('[data-shell-control="notifications"]') as HTMLElement);
    const panel = await screen.findByRole('region');
    fireEvent.mouseDown(panel);
    expect(screen.queryByRole('region')).not.toBeNull();
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
  });
});
