'use client';
import { Search } from 'lucide-react';

/**
 * The header's search trigger: the button that opens the command palette.
 *
 * Lifted from the legacy header (its `headerSearch`, lines 224-245) unchanged, including the
 * keyboard hint that is hidden below `sm`, so the pill is the same in every application. It is a
 * button, not a field: typing happens in the palette, which is what makes ⌘K and the click the
 * same path.
 */
export function ShellSearchTrigger({
  label,
  open,
  onOpen,
  controlsId,
}: {
  label: string;
  open: boolean;
  onOpen: () => void;
  /** The palette's element id, so the button announces what it controls. */
  controlsId: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${label} ⌘K`}
      aria-expanded={open}
      aria-controls={controlsId}
      aria-keyshortcuts="Meta+K Control+K"
      data-shell-control="search"
      className="flex min-w-0 max-w-sm flex-1 items-center gap-3 rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] bg-[color-mix(in_oklab,var(--muted)_40%,transparent)] px-3 py-2 text-start transition-all hover:border-[color-mix(in_oklab,var(--ring)_40%,transparent)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <Search className="size-4 shrink-0 text-[var(--muted-foreground)]" />
      <span className="truncate text-sm text-[var(--muted-foreground)]">{label}</span>
      <kbd
        aria-hidden="true"
        className="ms-auto hidden rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 font-mono-tech text-3xs text-[var(--muted-foreground)] sm:block"
      >
        ⌘K
      </kbd>
    </button>
  );
}
