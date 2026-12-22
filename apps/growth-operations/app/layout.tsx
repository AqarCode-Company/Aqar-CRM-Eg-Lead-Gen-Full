import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AppShellHost } from './shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'AqarCode Growth & Operations',
  description: 'Marketing, channels, automation and operational intelligence.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <AppShellHost initialLocale={locale}>{children}</AppShellHost>
      </body>
    </html>
  );
}
