import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AppProviders } from './providers';
import type { Locale } from '@aqar/i18n';
import './globals.css';

export const metadata: Metadata = {
  title: 'AqarCode Venture Studio',
  description: 'Idea management and opportunity discovery for the Aqar platform.',
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const locale: Locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <AppProviders initialLocale={locale}>{children}</AppProviders>
      </body>
    </html>
  );
}
