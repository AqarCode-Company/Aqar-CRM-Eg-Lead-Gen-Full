import type { ReactNode } from 'react';
import { CompetitorsNavigation } from './CompetitorsNavigation';
import { DataRefreshProvider } from './DataRefresh';

/**
 * The routes of this module share one host, so a screen that writes can tell the others. The
 * provider sits here rather than in each page because it has to outlive the route it was written on:
 * an import finishes on `/competitors/import`, and the directory it changed is a different route.
 */
export default function CompetitorsLayout({ children }: { children: ReactNode }) {
  return (
    <DataRefreshProvider>
      <main className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
        <CompetitorsNavigation />
        {children}
      </main>
    </DataRefreshProvider>
  );
}
