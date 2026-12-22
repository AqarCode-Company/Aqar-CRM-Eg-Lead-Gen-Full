import type { ReactNode } from 'react';
import { AppShellHost } from '../shell';

/**
 * The screens that render inside the product's shell.
 *
 * Sign-in and the bootstrap routes sit outside this group on purpose: a shell around a sign-in
 * form is chrome the visitor has not earned yet. The root layout keeps the providers; this group
 * adds the shell, so a route added at `app/` is bare by default and putting it here is the
 * deliberate act that gives it the shell.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShellHost>{children}</AppShellHost>;
}
