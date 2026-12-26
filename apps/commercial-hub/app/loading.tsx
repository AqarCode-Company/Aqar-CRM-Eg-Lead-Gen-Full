'use client';

import { Page } from '@aqar/ui/layout';
import { LoadingState } from '@aqar/ui/primitives';

/** Shared route-level loading boundary using the design-system page kit and skeleton primitive. */
export default function Loading() {
  return (
    // The shell owns the document's one <main> landmark. A route-level boundary that also renders
    // one puts two landmarks in the document, which is invalid HTML and an accessibility defect.
    <div>
      <Page>
        <LoadingState rows={6} />
      </Page>
    </div>
  );
}
