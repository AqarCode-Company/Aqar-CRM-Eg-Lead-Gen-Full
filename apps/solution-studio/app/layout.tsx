import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Providers } from './providers';
import type { Locale } from '@aqar/i18n';
import './globals.css';

export const metadata: Metadata = {
  title: 'AqarCode Solution Studio',
  description: 'Solution design and product development for the Aqar platform.',
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // One read of the cookie feeds both <html lang dir> and the client provider, so the first
  // client render starts from what the server rendered instead of from localStorage.
  const store = await cookies();
  const locale: Locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <Providers initialLocale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
