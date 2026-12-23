'use client';

import { Page } from '@aqar/ui/layout';
import { LoadingState } from '@aqar/ui/primitives';

/** Shared route-level loading boundary using the design-system page kit and skeleton primitive. */
export default function Loading() {
  return (
    <main>
      <Page>
        <LoadingState rows={6} />
      </Page>
    </main>
  );
}
