import type { ReactNode } from 'react';

/**
 * The competitor screens' content column.
 *
 * The navigation that used to sit above them is the shell's sidebar now, and the shell owns the
 * <main> the pages scroll in, so this is only the width the competitor screens are laid out at.
 */
export default function CompetitorsLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">{children}</div>;
}
