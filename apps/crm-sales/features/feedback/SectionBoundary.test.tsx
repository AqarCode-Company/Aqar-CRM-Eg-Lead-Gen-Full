import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionBoundary } from './SectionBoundary';

let broken = true;
function Chart() {
  if (broken) throw new Error('chart');
  return <p>chart drawn</p>;
}

describe('SectionBoundary', () => {
  beforeEach(() => {
    broken = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it.each([
    ['ar', 'جرّب تاني'],
    ['en', 'Try again'],
  ] as const)('speaks %s and draws the section again on retry', async (locale, retry) => {
    render(
      <I18nProvider initialLocale={locale}>
        <p>the rest</p>
        <SectionBoundary where="test"><Chart /></SectionBoundary>
      </I18nProvider>,
    );
    expect(screen.getByText('the rest')).toBeTruthy();
    broken = false;
    fireEvent.click(await screen.findByRole('button', { name: retry }));
    expect(screen.getByText('chart drawn')).toBeTruthy();
  });
});
