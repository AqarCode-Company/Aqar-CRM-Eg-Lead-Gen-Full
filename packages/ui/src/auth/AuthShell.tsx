'use client';
import type { ReactNode } from 'react';
import { useI18n } from '@aqar/i18n';
import { ShellBrand } from '../shell/ShellFrame';
import { ShellLocaleSwitch } from '../shell/ShellLocaleSwitch';
import { useInsideMainLandmark } from '../shell/SignedOutFrame';

/**
 * The authentication screen's own layout: the brand, the form, and nothing else.
 *
 * Sign-in is not a workspace screen. It renders before there is a session, so it has no header,
 * no sidebar, no footer and no breadcrumb - the workspace shell belongs on the pages behind the
 * door, not on the door. It used to render inside `AppShell` in every application, which is what
 * put a sidebar beside a sign-in form.
 *
 * The brand lockup is `ShellBrand`, the same one the sidebar and the public pages use, so the
 * product does not grow a second lockup on its own front door. Everything here is composed from
 * tokens: the column centres on the viewport, the card is the one card, and the rhythm inside it
 * is the stack's, so the spacing guard measures the same numbers it measures everywhere else.
 *
 * The column is a `<main>`: taking the sign-in screen out of the shell took the only main
 * landmark these routes had, and a page whose content sits in no landmark is worse for a
 * screen reader than one inside a shell. The element is the layout's outer box, so it adds
 * no box of its own and the measured regions do not move.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  // Inside the signed-out frame the page already has its main landmark, and two of them is the
  // defect the frame exists to prevent. The column keeps every class and every box; only the
  // element changes, so the audit measures the same regions either way.
  const insideMainLandmark = useInsideMainLandmark();
  const Root = insideMainLandmark ? 'div' : 'main';
  return (
    <Root className="crm-auth">
      <div className="crm-auth-brand">
        <ShellBrand name={t('app.name')} tagline={t('app.brandTagline')} />
        <ShellLocaleSwitch variant="plain" />
      </div>
      <div className="crm-auth-card" data-a11y-auth="card">
        {children}
      </div>
      <p className="crm-auth-note">{t('app.footer')}</p>
    </Root>
  );
}
