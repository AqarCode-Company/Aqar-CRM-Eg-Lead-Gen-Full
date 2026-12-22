import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { AppShellHost } from '../shell';

/**
 * The workspace routes: everything that renders inside the product's shell.
 *
 * The legal pages and the sign-in screen are deliberately outside this group - they bring their own
 * chrome (the public shell, and a sign-in card), and nesting one shell inside the other would give
 * them two sidebars.
 */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return <AppShellHost initialLocale={locale}>{children}</AppShellHost>;
}
