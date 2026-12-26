// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { AuthShell } from './AuthShell';
import { SignedOutFrame } from '../shell/SignedOutFrame';

/**
 * The sign-in screen's contract.
 *
 * It renders before there is a session, so it must not carry the workspace chrome - no header, no
 * sidebar, no footer, no breadcrumb. It used to render inside `AppShell` in every application,
 * which put a sidebar and a breadcrumb beside a sign-in form.
 *
 * The five `data-a11y-auth` regions are the audit's handles: `scripts/a11y/audit.mjs` measures each
 * one against the 4/8/12/16/24/32 scale on the signed-out route and the gate fails a region it
 * cannot find, so a screen that loses one of them fails rather than passes quietly. The card is the
 * shell's own; the other four belong to the form and are asserted in the auth package's own test.
 */

afterEach(() => {
  cleanup();
});

describe('the auth layout', () => {
  it('renders no workspace chrome', () => {
    const { container } = render(
      <I18nProvider>
        <AuthShell>
          <p>form goes here</p>
        </AuthShell>
      </I18nProvider>,
    );

    expect(container.querySelector('.crm-shell-header')).toBeNull();
    expect(container.querySelector('.crm-shell-sidebar')).toBeNull();
    expect(container.querySelector('.crm-shell-nav')).toBeNull();
    expect(container.querySelector('.crm-shell-footer')).toBeNull();
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelector('nav')).toBeNull();
    expect(container.querySelector('footer')).toBeNull();
    expect(screen.getByText('form goes here')).toBeTruthy();
  });

  it('marks the card the audit measures', () => {
    const { container } = render(
      <I18nProvider>
        <AuthShell>
          <p>form goes here</p>
        </AuthShell>
      </I18nProvider>,
    );

    const card = container.querySelector('[data-a11y-auth="card"]');
    expect(card).not.toBeNull();
    expect(card?.className).toContain('crm-auth-card');
  });

  it('is the page main landmark, and the card sits inside it', () => {
    const { container } = render(
      <I18nProvider>
        <AuthShell>
          <p>form goes here</p>
        </AuthShell>
      </I18nProvider>,
    );

    // Taking the sign-in screen out of the shell took the only main landmark these routes had, and
    // `scripts/a11y/app-route.mjs` fails a route that renders none. Exactly one, so a second main
    // nested inside this one fails here rather than passing as "a landmark exists".
    const mains = container.querySelectorAll('main');
    expect(mains).toHaveLength(1);
    const main = mains[0];
    expect(main.className).toContain('crm-auth');
    expect(main.querySelector('[data-a11y-auth="card"]')).not.toBeNull();
    expect(main.textContent).toContain('form goes here');
  });

  it('keeps the shared brand lockup and the language switch', () => {
    const { container } = render(
      <I18nProvider>
        <AuthShell>
          <p>form goes here</p>
        </AuthShell>
      </I18nProvider>,
    );

    expect(container.querySelector('.crm-shell-brand')).not.toBeNull();
    expect(screen.getByRole('button', { name: /English|العربية|التبديل/ })).toBeTruthy();
  });
  it('steps down to a plain column inside the signed-out frame, so the page has one main', () => {
    const { container } = render(
      <I18nProvider>
        <SignedOutFrame>
          <AuthShell>
            <p>form goes here</p>
          </AuthShell>
        </SignedOutFrame>
      </I18nProvider>,
    );

    // The frame owns the landmark for a protected route whose shell stepped aside; a second one
    // from the sign-in column is the same defect the frame exists to prevent.
    const mains = container.querySelectorAll('main');
    expect(mains).toHaveLength(1);
    expect(mains[0].className).not.toContain('crm-auth');
    expect(mains[0].querySelector('.crm-auth')).not.toBeNull();
    expect(mains[0].textContent).toContain('form goes here');
  });
});
