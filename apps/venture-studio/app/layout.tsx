import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AppProviders } from './providers';
import type { Locale } from '@aqar/i18n';
import './globals.css';
import { THEME_COOKIE, resolveTheme, oneAddressScript } from '@aqar/ui/shell';

export const metadata: Metadata = {
  title: 'AqarCode Venture Studio',
  description: 'Idea management and opportunity discovery for the Aqar platform.',
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const locale: Locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  // The saved theme is a cookie for the same reason the locale is: the class has to be on
  // <html> in the first paint, or a reader who chose light sees a dark flash.
  const theme = resolveTheme(store.get(THEME_COOKIE)?.value);
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} className={theme === 'dark' ? 'dark' : undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: oneAddressScript('venture-studio') }} />
        <script
          dangerouslySetInnerHTML={{
            __html: "(function(){try{var pair=document.cookie.split('; ').find(function(value){return value.indexOf('aqar_theme=')===0;});var mode=pair?pair.slice(11):null;if(!mode){var saved=localStorage.getItem('aqar.theme');if(saved==='dark'||saved==='light'){mode=saved;document.cookie='aqar_theme='+mode+'; path=/; max-age=31536000; samesite=lax';}}if(mode){document.documentElement.classList.toggle('dark',mode==='dark');document.documentElement.style.colorScheme=mode;}}catch(_){}})();",
          }}
        />
      </head>
      <body>
        <AppProviders initialLocale={locale} localeRecorded={store.has('locale')}>{children}</AppProviders>
      </body>
    </html>
  );
}
