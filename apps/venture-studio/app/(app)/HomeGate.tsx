'use client';

import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { useOptionalTenant } from '@aqar/tenant-context';
import { LoadingState } from '@aqar/ui/primitives';
import { SetupNotice } from '@aqar/ui/workspace';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { HomeView } from '../../features/home/HomeView';

/**
 * The application's entrance, inside the shell.
 *
 * It decides who gets here; `HomeView` is the screen.
 */
export function HomeGate() {
  const { user, authReady, authConfigured } = useAuth();
  const { t } = useI18n();
  const workspace = useOptionalTenant();
  const gate = resolveSessionGate({ authReady, user, authConfigured });

  if (gate.state === 'loading') return <LoadingState rows={4} />;
  if (gate.state === 'unconfigured') {
    return <SetupNotice title={t('authConfig.title')} body={t('authConfig.body')} />;
  }
  if (gate.state === 'signed-out') return <LoginScreen />;

  return <HomeView ownerName={workspace?.ownerName || gate.user.displayName || gate.user.email || ''} />;
}
