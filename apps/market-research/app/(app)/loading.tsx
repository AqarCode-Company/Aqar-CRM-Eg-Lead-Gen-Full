'use client';

import { LoadingState } from '@aqar/ui/primitives';

/**
 * The workspace loading boundary, inside the authenticated shell.
 *
 * `app/loading.tsx` sits above `(app)/layout.tsx`, so its fallback replaced the whole frame: the
 * first two seconds of every workspace route were a bare page with no sidebar, header or footer,
 * and the frame then appeared around the content. This boundary is below the shell layout, so only
 * the content area swaps and the frame stays where it was. It paints no `<main>` and no header -
 * the shell owns both, and a second one is a second product.
 */
export default function WorkspaceLoading() {
  return (
    <div className="crm-page-stack">
      <LoadingState rows={6} />
    </div>
  );
}
