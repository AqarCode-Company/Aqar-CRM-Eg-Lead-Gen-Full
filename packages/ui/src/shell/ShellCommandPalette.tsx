'use client';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Search } from 'lucide-react';
import { cn, normalizeArabicText } from '@aqar/shared-utils';
import { Input } from '../Primitives';
import { useFocusTrap } from '../useFocusTrap';

/** The id the header's search trigger points at with `aria-controls`. */
export const SHELL_PALETTE_ID = 'crm-command-palette';

export interface ShellPaletteItem {
  id: string;
  label: string;
  /** A section heading, shown once above the rows that belong to it. */
  group?: string;
  /** A trailing hint, for a real keyboard shortcut. Never a repeated section name. */
  hint?: string;
  searchText?: string;
  icon?: ComponentType<{ className?: string }>;
  onSelect: () => void;
}

/**
 * The command palette: one dialog over everything the shell can act on.
 *
 * It was the legacy app's `src/components/layout/CommandPalette.tsx`, and it is here for the same
 * reason the shell is: every application needs it, so a copy per application is the drift this
 * module exists to prevent. The shell fills it with the navigation it already renders; a host adds
 * its own rows (search results, a create action) through `items`.
 *
 * The filter uses the shared Arabic normaliser, so a query typed without hamza, or with a bare
 * alef, still finds the screen.
 */
export function ShellCommandPalette({
  open,
  onClose,
  items,
  title,
  placeholder,
  emptyLabel,
  loading = false,
  loadingLabel = '…',
  onQueryChange,
  id = SHELL_PALETTE_ID,
}: {
  open: boolean;
  onClose: () => void;
  items: ShellPaletteItem[];
  title: string;
  placeholder: string;
  emptyLabel: string;
  loading?: boolean;
  loadingLabel?: string;
  onQueryChange?: (query: string) => void;
  id?: string;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useFocusTrap<HTMLDivElement>(open);
  const listId = useId();

  const filtered = useMemo(() => {
    const q = normalizeArabicText(query);
    if (!q) return items;
    return items.filter((item) => normalizeArabicText([item.label, item.searchText ?? ''].join(' ')).includes(q));
  }, [items, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActive(0);
      return;
    }
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 10);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    setActive(0);
    onQueryChange?.(query);
  }, [query, onQueryChange]);

  if (!open) return null;

  const choose = (item: ShellPaletteItem | undefined) => {
    if (!item) return;
    item.onSelect();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[var(--z-palette)] flex items-start justify-center bg-black/50 p-4 pt-[var(--palette-offset-block)] backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        id={id}
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--popover)] shadow-[var(--shadow-popover)]"
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, filtered.length - 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            choose(filtered[active]);
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-3 py-2.5">
          <Search className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <Input
            ref={inputRef}
            variant="bare"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={filtered.length > 0 ? `${listId}-opt-${active}` : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
          />
          <kbd className="hidden rounded-md border border-[var(--border)] bg-[var(--canvas)] px-1.5 py-0.5 font-mono-tech text-3xs text-[var(--muted-foreground)] sm:block">
            ESC
          </kbd>
        </div>

        <div id={listId} role="listbox" aria-label={title} className="max-h-80 overflow-y-auto p-1.5">
          {loading && (
            <div role="status" aria-live="polite" className="px-3 py-2 text-xs text-[var(--muted-foreground)]">
              {loadingLabel}
            </div>
          )}
          {filtered.length === 0 && !loading ? (
            <div className="px-3 py-6 text-center text-xs text-[var(--muted-foreground)]">{emptyLabel}</div>
          ) : (
            filtered.map((item, index) => {
              const Icon = item.icon;
              const showGroup = Boolean(item.group) && filtered[index - 1]?.group !== item.group;
              return (
                <Fragment key={item.id}>
                  {showGroup && (
                    <div
                      role="presentation"
                      className="px-2.5 pb-1 pt-2 text-3xs font-medium tracking-wide text-[var(--muted-foreground)]"
                    >
                      {item.group}
                    </div>
                  )}
                  <button
                    id={`${listId}-opt-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(item)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-sm transition-colors',
                      index === active
                        ? 'bg-[var(--surface-secondary)] text-[var(--foreground)]'
                        : 'text-[var(--foreground)]',
                    )}
                  >
                    {Icon && <Icon className="size-4 shrink-0 text-[var(--muted-foreground)]" />}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint && (
                      <span className="shrink-0 font-mono-tech text-3xs text-[var(--muted-foreground)]">
                        {item.hint}
                      </span>
                    )}
                  </button>
                </Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
