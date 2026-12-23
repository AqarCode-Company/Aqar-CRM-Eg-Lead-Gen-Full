'use client';

import { useEffect, useState } from 'react';
import { Page } from '@aqar/ui/layout';
import { ErrorState } from '@aqar/ui/primitives';

/** Shared route-level error boundary using the design-system page kit and error primitive. */
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [isEn, setIsEn] = useState(false);

  useEffect(() => {
    setIsEn(document.documentElement.lang === 'en');
  }, []);

  return (
    <main>
      <Page title={isEn ? 'Something went wrong' : 'حدث خطأ ما'}>
        <ErrorState
          message={
            isEn
              ? 'Something went wrong while loading this page. Please try again.'
              : 'حدث خطأ أثناء تحميل هذه الصفحة. يرجى المحاولة مرة أخرى.'
          }
          onRetry={reset}
          retryLabel={isEn ? 'Try again' : 'إعادة المحاولة'}
        />
      </Page>
    </main>
  );
}
