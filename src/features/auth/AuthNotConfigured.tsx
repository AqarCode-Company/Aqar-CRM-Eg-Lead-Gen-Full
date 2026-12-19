import { Lock } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { missingFirebaseVars } from '../../firebase/config';
import { Alert, Panel, Row, Stack } from '../../components/ui/Layout';

/**
 * Shown instead of the sign-in card when the Firebase web config is incomplete.
 *
 * The config module used to throw while it loaded, which killed the app before React could mount and
 * left a blank page with the reason only in the browser console. The same failure is now said on the
 * shell, in the reader's language, with the exact .env names that are empty.
 */
export function AuthNotConfigured() {
  const { t } = useI18n();

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center">
      <div className="max-w-md w-full">
        <Panel>
          <Stack space="loose">
            <Row wrap={false}>
              <Lock className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span className="text-xs text-[var(--muted-foreground)]">{t('app.privateWorkspace')}</span>
            </Row>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)] text-balance">
              {t('authConfig.title')}
            </h1>
            <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
              {t('authConfig.body')}
            </p>
            <Alert tone="error" title={t('authConfig.missing')}>
              <ul className="crm-stack list-none" data-space="tight">
                {missingFirebaseVars.map((name) => (
                  <li key={name} className="font-mono-tech text-xs">
                    {name}
                  </li>
                ))}
              </ul>
            </Alert>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('authConfig.hint')}</p>
          </Stack>
        </Panel>
      </div>
    </div>
  );
}
