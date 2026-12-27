'use client';

import Link from 'next/link';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { useOptionalTenant } from '@aqar/tenant-context';
import { LoadingState } from '@aqar/ui/primitives';
import { resolveSessionGate } from '@aqar/permissions/session-gate';

/**
 * The application's entrance, inside the shell.
 *
 * It names the workspace and leads to the two screens this application owns. Navigation, language
 * and sign-out belong to the shell around it.
 */
export function HomeGate() {
  const { user, authReady, authConfigured } = useAuth();
  const { t } = useI18n();
  const workspace = useOptionalTenant();
  const gate = resolveSessionGate({ authReady, user, authConfigured });

  if (gate.state === 'loading') return <LoadingState rows={4} />;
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
  if (gate.state === 'signed-out') return <LoginScreen />;

  return (
    <section className="crm-foundation">
      <section className="crm-foundation-card">
        <h1 className="crm-foundation-title">{t('nav.apps.ventureStudio')}</h1>
        <p className="crm-foundation-text">
          {workspace?.ownerName || gate.user.displayName || gate.user.email}
        </p>
        <p className="crm-foundation-text">
          <Link className="crm-foundation-accent" href="/ideas">{t('nav.ideas')}</Link>
          {' · '}
          <Link className="crm-foundation-accent" href="/opportunity-discovery">{t('nav.opportunityDiscovery')}</Link>
        </p>
      </section>
    </section>
  );
}
