import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { I18nProvider, useI18n } from '../../src/i18n/I18nContext';
import { StyleGuideView } from '../../src/features/style/StyleGuideView';
import { ProspectsView } from '../../src/features/prospects/ProspectsView';

/**
 * A capture harness, not part of the app.
 *
 * It mounts a screen in the same content column the app's shell gives it, with the real
 * stylesheet and the real components, so a screenshot shows what the screen looks like
 * without needing a signed-in session and a seeded database. `?view=style` or
 * `?view=prospects` picks the screen, and `?locale=en` captures the English side of the
 * same screen, so the two scripts can be compared at the same size.
 */
const params = new URLSearchParams(window.location.search);
const view = params.get('view') === 'prospects' ? 'prospects' : 'style';
const locale = params.get('locale') === 'en' ? 'en' : 'ar';

try {
  localStorage.setItem('aqarcode_crm_locale', locale);
} catch {
  // a capture run without storage still renders, in Arabic
}

function Frame() {
  const { dir } = useI18n();
  return (
    <div dir={dir} className="min-h-dvh bg-[var(--canvas)] text-[var(--foreground)]">
      <main className="crm-scroll-content">
        <div className="w-full">
          {view === 'prospects' ? <ProspectsView /> : <StyleGuideView />}
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <Frame />
  </I18nProvider>,
);
