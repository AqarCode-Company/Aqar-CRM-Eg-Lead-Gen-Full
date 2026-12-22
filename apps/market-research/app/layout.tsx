import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Providers } from './providers';
import { AppShellHost } from './shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'AqarCode Market Research',
  description: 'Market intelligence and problem validation for the Aqar platform.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <Providers>
          <AppShellHost>{children}</AppShellHost>
        </Providers>
      </body>
    </html>
  );
}
