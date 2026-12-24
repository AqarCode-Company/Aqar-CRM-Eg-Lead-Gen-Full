'use client';
import { LogOut } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Tooltip } from '../Tooltip';

/**
 * Sign out, in the sidebar footer beside the language switch.
 *
 * The legacy shell's (its sidebar actions, lines 390-399): the same bordered icon button, the same
 * error tone on hover. The action itself is the host's - it owns the session - so the shell renders
 * this only when a host passes `onSignOut`.
 */
export function ShellSignOut({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useI18n();
  return (
    <Tooltip label={t('app.signOut')} side="top">
      <button
        type="button"
        onClick={onSignOut}
        aria-label={t('app.signOut')}
        data-shell-control="sign-out"
        className="grid size-8 shrink-0 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[var(--error-muted)] hover:text-[var(--error-text)]"
      >
        <LogOut className="size-4" />
      </button>
    </Tooltip>
  );
}
