import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { I18nProvider, useI18n } from '../../src/i18n/I18nContext';
import { StyleGuideView } from '../../src/features/style/StyleGuideView';
import { ProspectsView } from '../../src/features/prospects/ProspectsView';
import { WebsitesView } from '../../src/features/websites/WebsitesView';

/**
 * A capture harness, not part of the app.
 *
 * It mounts a screen in the same content column the app's shell gives it, with the real
 * stylesheet and the real components, so a screenshot shows what the screen looks like
 * without needing a signed-in session and a seeded database. `?view=style`, `?view=prospects` or
 * `?view=websites` picks the screen, `?lang=ar|en` picks the language and the direction.
 */
const params = new URLSearchParams(window.location.search);
const requested = params.get('view');
const view = requested === 'prospects' || requested === 'websites' ? requested : 'style';
const lang = params.get('lang') === 'en' ? 'en' : 'ar';

function SetLocale() {
  const { locale, setLocale } = useI18n();
  useEffect(() => {
    if (locale !== lang) setLocale(lang);
  }, [locale]);
  return null;
}

function Frame() {
  const { dir } = useI18n();
  return (
    <div dir={dir} className="min-h-dvh bg-[var(--canvas)] text-[var(--foreground)]">
      <main className="crm-scroll-content">
        <div className="w-full">
          {view === 'websites' ? <WebsitesView /> : view === 'prospects' ? <ProspectsView /> : <StyleGuideView />}
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <SetLocale />
    <Frame />
  </I18nProvider>,
);
