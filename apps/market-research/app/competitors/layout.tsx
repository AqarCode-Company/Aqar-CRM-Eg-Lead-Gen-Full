import type { ReactNode } from 'react';
import { CompetitorsNavigation } from './CompetitorsNavigation';

export default function CompetitorsLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <CompetitorsNavigation />
      {children}
    </main>
  );
}
