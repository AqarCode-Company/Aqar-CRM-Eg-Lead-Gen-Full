import React, { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { Tooltip } from './Tooltip';

/**
 * Shared controls that were previously hand-rolled in feature views.
 *
 * Each one owns its behaviour and its tokens so that a control looks and acts the
 * same everywhere: the same focus ring, the same hover surface, the same radius.
 * Nothing here changes what a click does; it only centralises how a control is
 * built and makes the accessible name part of the component's contract.
 */

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]';

export type ControlTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

const TONE_CLASSES: Record<ControlTone, string> = {
  neutral:
    'bg-[var(--surface-secondary)] text-[var(--muted-foreground)] border-[var(--border)]',
  success: 'bg-[var(--success-muted)] text-[var(--success)] border-[color-mix(in_oklab,var(--success)_35%,transparent)]',
  warning: 'bg-[var(--warning-muted)] text-[var(--warning)] border-[color-mix(in_oklab,var(--warning)_35%,transparent)]',
  danger: 'bg-[var(--error-muted)] text-[var(--error)] border-[color-mix(in_oklab,var(--error)_35%,transparent)]',
  info: 'bg-[var(--info-muted)] text-[var(--info)] border-[color-mix(in_oklab,var(--info)_35%,transparent)]',
  accent: 'bg-[color-mix(in_oklab,var(--accent)_15%,transparent)] text-[var(--accent)] border-[color-mix(in_oklab,var(--accent)_35%,transparent)]',
};

// =============================================================================
// IconButton — an icon-only control that always names itself
// =============================================================================

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Accessible name. Shown as the tooltip on hover and on keyboard focus. */
  label: string;
  variant?: 'ghost' | 'secondary' | 'outline' | 'danger';
  size?: 'sm' | 'md';
  side?: 'top' | 'bottom';
  children: React.ReactNode;
}

export function IconButton({
  label,
  variant = 'ghost',
  size = 'md',
  side = 'top',
  className = '',
  children,
  ...props
}: IconButtonProps) {
  const sizeCls = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  const variantMap: Record<NonNullable<IconButtonProps['variant']>, string> = {
    ghost:
      'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] border border-transparent',
    secondary:
      'bg-[var(--surface-secondary)] text-[var(--foreground)] border border-[var(--border)] hover:bg-[var(--surface-muted)]',
    outline:
      'bg-transparent text-[var(--foreground)] border border-[var(--border)] hover:bg-[var(--surface-secondary)]/70',
    danger:
      'text-[var(--error)] hover:bg-[var(--error-muted)] border border-transparent',
  };

  return (
    <Tooltip label={label} side={side}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          'inline-flex items-center justify-center rounded-lg shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:pointer-events-none',
          sizeCls,
          variantMap[variant],
          FOCUS_RING,
          className,
        )}
        {...props}
      >
        {children}
      </button>
    </Tooltip>
  );
}

// =============================================================================
// Badge / StatusPill
// =============================================================================

export function Badge({
  tone = 'neutral',
  className = '',
  children,
}: {
  tone?: ControlTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-2xs font-medium leading-5 whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusPill({
  label,
  tone = 'neutral',
  dot = true,
  className = '',
}: {
  label: string;
  tone?: ControlTone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-2xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />}
      {label}
    </span>
  );
}

// =============================================================================
// Tabs
// =============================================================================

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className = '',
  label,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)]/60 p-1',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 h-7 text-xs font-medium transition-colors duration-150 cursor-pointer',
              active
                ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
              FOCUS_RING,
            )}
          >
            {item.label}
            {typeof item.count === 'number' && (
              <span className="text-3xs tabular-nums text-[var(--muted-foreground)]">
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// =============================================================================
// Pagination
// =============================================================================

export function Pagination({
  page,
  pageCount,
  onChange,
  previousLabel = 'Previous',
  nextLabel = 'Next',
  className = '',
}: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  const atStart = page <= 1;
  const atEnd = page >= pageCount;
  return (
    <nav
      aria-label="Pagination"
      className={cn('flex items-center justify-between gap-3 text-xs', className)}
    >
      <button
        type="button"
        onClick={() => onChange(page - 1)}
        disabled={atStart}
        className={cn(
          'inline-flex h-8 items-center rounded-lg border border-[var(--border)] px-3 font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-secondary)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer',
          FOCUS_RING,
        )}
      >
        {previousLabel}
      </button>
      <span className="tabular-nums text-[var(--muted-foreground)]">
        {page} / {pageCount}
      </span>
      <button
        type="button"
        onClick={() => onChange(page + 1)}
        disabled={atEnd}
        className={cn(
          'inline-flex h-8 items-center rounded-lg border border-[var(--border)] px-3 font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-secondary)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer',
          FOCUS_RING,
        )}
      >
        {nextLabel}
      </button>
    </nav>
  );
}

// =============================================================================
// FilterChip
// =============================================================================

export function FilterChip({
  label,
  active = false,
  onClick,
  onClear,
  clearLabel,
  className = '',
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  onClear?: () => void;
  clearLabel?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 h-7 text-xs transition-colors',
        active
          ? 'border-[color-mix(in_oklab,var(--accent)_40%,transparent)] bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] text-[var(--accent)]'
          : 'border-[var(--border)] bg-[var(--surface-secondary)]/60 text-[var(--muted-foreground)]',
        className,
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className={cn('cursor-pointer rounded-full px-0.5 font-medium', FOCUS_RING)}
      >
        {label}
      </button>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel ?? `Clear ${label}`}
          className={cn(
            'grid h-4 w-4 place-items-center rounded-full text-3xs leading-none hover:bg-[var(--surface-muted)] cursor-pointer',
            FOCUS_RING,
          )}
        >
          ×
        </button>
      )}
    </span>
  );
}

// =============================================================================
// Table primitives
// =============================================================================

export function Table({
  className = '',
  containerClassName = '',
  scroll = 'none',
  minInline = 'none',
  children,
  ...props
}: React.TableHTMLAttributes<HTMLTableElement> & {
  containerClassName?: string;
  /** How tall the scroll box may get before the rows scroll inside it. */
  scroll?: 'none' | 'default' | 'compact' | 'tall';
  /** How wide the table is before the box scrolls sideways. */
  minInline?: 'none' | 'narrow' | 'wide';
}) {
  // The table owns its own scroll box: the header sticks to the top of that box and the
  // horizontal scrollbar sits at the bottom of it, so neither one scrolls away with the page.
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onScroll = () => setScrolled(wrap.scrollTop > 1);
    onScroll();
    wrap.addEventListener('scroll', onScroll, { passive: true });
    return () => wrap.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div
      ref={wrapRef}
      data-scrolled={scrolled ? 'true' : 'false'}
      data-scroll={scroll === 'none' ? undefined : scroll}
      className={cn(
        'crm-table relative w-full overflow-auto overscroll-contain rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]',
        scroll !== 'none' && 'crm-table-scroll',
        containerClassName,
      )}
    >
      <table
        className={cn(
          'w-full border-collapse text-sm',
          minInline === 'narrow' && 'min-w-[var(--table-min-inline-narrow)]',
          minInline === 'wide' && 'min-w-[var(--table-min-inline-wide)]',
          className,
        )}
        {...props}
      >
        {children}
      </table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="text-2xs uppercase tracking-wide text-[var(--muted-foreground)]">
      {children}
    </thead>
  );
}

export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-[var(--border)]">{children}</tbody>;
}

export function TR({
  className = '',
  children,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={cn('transition-colors hover:bg-[var(--surface-secondary)]/50', className)} {...props}>
      {children}
    </tr>
  );
}

export function TH({
  className = '',
  children,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn('px-3 py-2 text-start font-medium whitespace-nowrap', className)}
      {...props}
    >
      {children}
    </th>
  );
}

export function TD({
  className = '',
  children,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn('px-3 py-2.5 align-middle', className)} {...props}>
      {children}
    </td>
  );
}

// =============================================================================
// Skeleton
// =============================================================================

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-[var(--surface-secondary)]', className)}
    />
  );
}
