'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorImportView } from '../../../features/competitors/CompetitorImportView';
import { useDataRefresh } from '../DataRefresh';

/**
 * The import route hands a completed import to the module host, which is what re-reads the
 * directory, the overview and the insights the import changed.
 */
export function CompetitorImportGate() {
  const { authReady, user } = useAuth();
  const { notifyDataChanged } = useDataRefresh();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <CompetitorImportView onImported={notifyDataChanged} />;
}
