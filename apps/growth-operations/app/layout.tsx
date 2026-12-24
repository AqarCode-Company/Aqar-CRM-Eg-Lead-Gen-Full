import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Providers } from './providers';
import './globals.css';
import { THEME_COOKIE, resolveTheme } from '@aqar/ui/shell';

export const metadata: Metadata = {
  title: 'AqarCode Growth & Operations',
  description: 'Marketing, channels, automation and operational intelligence.',
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  // The saved theme is a cookie for the same reason the locale is: the class has to be on
  // <html> in the first paint, or a reader who chose light sees a dark flash.
  const theme = resolveTheme(store.get(THEME_COOKIE)?.value);
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} className={theme === 'dark' ? 'dark' : undefined}>
      <body>
        <Providers initialLocale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
