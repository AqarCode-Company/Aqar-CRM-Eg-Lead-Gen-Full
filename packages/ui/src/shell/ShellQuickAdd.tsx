'use client';
import { Plus } from 'lucide-react';

/**
 * The header's one primary action.
 *
 * The legacy shell's quick-add (its header actions, lines 364-371): a filled button with the plus
 * icon, whose label is hidden below `sm` so a phone keeps the action without the words. It is in
 * the shell because the position and the weight are the shell's; what it creates is the host's, so
 * a host that has no create flow passes nothing and renders no button.
 */
export function ShellQuickAdd({ label, onSelect }: { label: string; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      data-shell-control="quick-add"
      className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-3 py-2 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90"
    >
      <Plus className="size-4" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
