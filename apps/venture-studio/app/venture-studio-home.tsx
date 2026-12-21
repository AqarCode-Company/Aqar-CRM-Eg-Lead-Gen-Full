'use client';

import { Globe2, LogOut } from 'lucide-react';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { useOptionalTenant } from '@aqar/tenant-context';

function FoundationCard({ children }: { children: React.ReactNode }) {
  return (
    <main className="crm-foundation">
      <section className="crm-foundation-card">{children}</section>
    </main>
  );
}

export function VentureStudioHome() {
  const { user, authReady, authConfigured, signOut } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const workspace = useOptionalTenant();

  if (!authReady) {
    return <FoundationCard><p role="status">{t('app.loadingWorkspace')}</p></FoundationCard>;
  }

  if (!authConfigured) {
    return (
      <FoundationCard>
        <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
        <p className="crm-foundation-text">{t('authConfig.body')}</p>
      </FoundationCard>
    );
  }

  if (!user) return <LoginScreen />;

  return (
    <FoundationCard>
      <h1 className="crm-foundation-title">{t('app.name')}</h1>
      <p className="crm-foundation-text">{t('app.privateWorkspace')}</p>
      <p className="crm-foundation-text" aria-live="polite">
        {workspace?.ownerName || user.displayName || user.email}
      </p>
      <div className="crm-runtime-actions">
        <button
          className="crm-runtime-button"
          type="button"
          aria-label={t(locale === 'ar' ? 'app.switchToEnglish' : 'app.switchToArabic')}
          onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
        >
          <Globe2 aria-hidden="true" size={18} />
          {t(locale === 'ar' ? 'common.english' : 'common.arabic')}
        </button>
        <button className="crm-runtime-button" type="button" onClick={() => void signOut()}>
          <LogOut aria-hidden="true" size={18} />
          {t('app.signOut')}
        </button>
      </div>
    </FoundationCard>
  );
}
