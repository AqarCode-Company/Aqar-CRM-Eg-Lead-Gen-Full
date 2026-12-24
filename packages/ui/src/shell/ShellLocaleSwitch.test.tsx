// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ShellLocaleSwitch } from './ShellLocaleSwitch';

afterEach(cleanup);

/**
 * The language control's accessible name contains the word it shows.
 *
 * It is the only control on the sign-in screen, and the a11y gate failed on all seven of them with
 * `label-content-name-mismatch`: the name was "EN — <the instruction in Arabic>" beside a button
 * that reads "English". A screen reader user who says "click English" is describing text the
 * control does not claim to have.
 */
describe('the language switch names what it shows', () => {
  for (const variant of ['plain', 'sidebar'] as const) {
    for (const locale of ['ar', 'en'] as const) {
      it(`contains its visible text on the ${variant} variant in ${locale}`, () => {
        render(
          <I18nProvider initialLocale={locale}>
            <ShellLocaleSwitch variant={variant} />
          </I18nProvider>,
        );
        const button = screen.getByRole('button');
        const name = button.getAttribute('aria-label') ?? '';
        const visible = (button.textContent ?? '').trim();
        expect(visible.length).toBeGreaterThan(0);
        expect(name.toLowerCase()).toContain(visible.toLowerCase());
      });
    }
  }
});
