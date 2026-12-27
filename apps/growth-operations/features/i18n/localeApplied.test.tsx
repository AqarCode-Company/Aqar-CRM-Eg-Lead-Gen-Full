import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, useI18n } from '@aqar/i18n';

/**
 * A language switch changes the client immediately and the server only on the next render.
 *
 * `generateMetadata` reads the `locale` cookie on the server, so a switch in place used to leave the
 * page in one language with its title and description in the other until the person navigated. The
 * provider now tells its host once the cookie carries the new locale, and the host asks the server
 * to render the route again.
 */
function Switch() {
  const { locale, setLocale } = useI18n();
  return (
    <button type="button" onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}>
      {locale}
    </button>
  );
}

// Unmount after each test: work the shell scheduled must not run once the test's window is gone.
afterEach(cleanup);

describe('a locale switch reaches the server', () => {
  it('tells the host once the new locale is in the cookie', async () => {
    const onLocaleApplied = vi.fn();
    render(
      <I18nProvider initialLocale="ar" onLocaleApplied={onLocaleApplied}>
        <Switch />
      </I18nProvider>,
    );

    // A first paint, or the pass that adopts a saved preference, must not ask for a render.
    expect(onLocaleApplied).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => expect(onLocaleApplied).toHaveBeenCalledTimes(1));
    expect(document.cookie).toContain('locale=en');
  });
});
