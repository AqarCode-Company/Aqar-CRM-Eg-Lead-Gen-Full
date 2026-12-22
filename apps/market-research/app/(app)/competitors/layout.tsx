import type { ReactNode } from 'react';
import { DataRefreshProvider } from './DataRefresh';

/**
 * The competitor screens' content column.
 *
 * The navigation that used to sit above them is the shell's sidebar now, the shell owns the
 * `<main>` the pages scroll in and the padding around it, and the page kit owns the stack between
 * the cards. So this file has nothing left to style: it exists because the routes share a segment,
 * not because they share a look.
 */
export default function CompetitorsLayout({ children }: { children: ReactNode }) {
  return <DataRefreshProvider>{children}</DataRefreshProvider>;
}
