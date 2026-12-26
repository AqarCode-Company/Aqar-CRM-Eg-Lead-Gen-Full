'use client';
import { redirect } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { GrowthHomeView } from '../../features/home/HomeView';

/**
 * The home route's session gate.
 *
 * This route had none: it rendered the workspace screen to whoever asked for it, and the shell
 * steps out of the way for a visitor who is not signed in, so a stranger got the page with no
 * shell, no landmark and no sign-in form. The gate is the same one the other applications keep -
 * nothing before the session is ready, the sign-in route instead of the screen when signed out,
 * and the screen only once there is a user.
 */
export function HomeGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { t } = useI18n();
  const gate = resolveSessionGate({ authReady, user, authConfigured });

  if (gate.state === 'loading') return <LoadingState rows={6} />;
  if (gate.state === 'unconfigured') {
    return (
      <section className="crm-foundation">
        <section className="crm-foundation-card">
          <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
          <p className="crm-foundation-text">{t('authConfig.body')}</p>
        </section>
      </section>
    );
  }
  if (gate.state === 'signed-out') redirect('/sign-in');
  return <GrowthHomeView />;
}
