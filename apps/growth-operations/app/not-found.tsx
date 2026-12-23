import Link from 'next/link';
import { cookies } from 'next/headers';
import { Page, Panel } from '@aqar/ui/layout';

/** Shared route-level 404 boundary supporting Arabic RTL and English LTR. */
export default async function NotFound() {
  const store = await cookies();
  const isEn = store.get('locale')?.value === 'en';

  return (
    <main>
      <Page title={isEn ? 'Page not found' : 'الصفحة غير موجودة'}>
        <Panel>
          <p className="text-sm text-[var(--muted-foreground)]">
            {isEn
              ? 'The requested page does not exist or may have been moved.'
              : 'الصفحة المطلوبة غير موجودة أو ربما تم نقلها.'}
          </p>
          <Link href="/" className="text-sm font-semibold text-[var(--primary)] underline">
            {isEn ? 'Back to home' : 'العودة إلى الرئيسية'}
          </Link>
        </Panel>
      </Page>
    </main>
  );
}
