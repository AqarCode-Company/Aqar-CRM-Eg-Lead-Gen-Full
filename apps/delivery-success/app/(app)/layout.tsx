import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { AppShellHost } from '../shell';

/**
 * The screens that render inside the product's shell.
 *
 * Sign-in, sign-out and error routes sit outside this group on purpose: a shell around a
 * sign-in form is chrome the visitor has not earned yet, and it was the first thing he called
 * out. A route added at `app/` is bare by default; putting it in this group is the deliberate act
 * that gives it the shell.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  // The class the server renders is this theme, so the shell is told the same one.
  const theme = store.get('aqar_theme')?.value === 'light' ? 'light' : 'dark';
  return <AppShellHost initialLocale={locale} initialTheme={theme}>{children}</AppShellHost>;
}
