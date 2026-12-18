import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { Tooltip } from './Tooltip';
import { FilterChip } from './Controls';
import { formatNumber } from '../../lib/formatting';
import { Button, Select } from './Primitives';

export type SortDir = 'asc' | 'desc';

export interface SortableTableHeadProps {
  label: string;
  active: boolean;
  dir: SortDir;
  onSort: () => void;
  align?: 'start' | 'end' | 'center';
  className?: string;
  /** Full label for the native tooltip when the column is too narrow to show it. */
  title?: string;
}

export function SortableTableHead({
  label,
  active,
  dir,
  onSort,
  align = 'start',
  className = '',
  title,
}: SortableTableHeadProps) {
  const alignCls =
    align === 'end'
      ? 'text-end justify-end'
      : align === 'center'
        ? 'text-center justify-center'
        : 'text-start justify-start';

  return (
    <th scope="col"
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('py-2.5 px-3 font-medium whitespace-normal select-none', className)}
    >
      {/* Only a column whose on-screen label is an abbreviation opens its full name. A
          header whose label is already complete gets no tooltip at all. */}
      {title && title !== label ? (
        <Tooltip label={title} side="top">
          <button
          type="button"
          onClick={onSort}
          className={cn(
            'inline-flex items-center gap-1.5 w-full rounded-md py-1 text-xs font-medium transition-colors duration-150 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            alignCls,
            active
              ? 'text-[var(--accent-text)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
          )}
        >
          <span className="truncate">{label}</span>
          {active ? (
            dir === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
            )
          ) : (
            <ArrowUpDown className="w-3 h-3 shrink-0 opacity-40 group-hover:opacity-90 transition-opacity" />
          )}
          </button>
        </Tooltip>
      ) : (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            'inline-flex items-center gap-1.5 w-full rounded-md py-1 text-xs font-medium transition-colors duration-150 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            alignCls,
            active
              ? 'text-[var(--accent-text)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
          )}
        >
          <span className="truncate">{label}</span>
          {active ? (
            dir === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
            )
          ) : (
            <ArrowUpDown className="w-3 h-3 shrink-0 opacity-40 group-hover:opacity-90 transition-opacity" />
          )}
        </button>
      )}
    </th>
  );
}

export interface ActiveFilterItem {
  key: string;
  label: string;
  value: string;
  onClear: () => void;
}

export function ActiveFilterBar({
  items,
  onClearAll,
  clearAllLabel,
}: {
  items: ActiveFilterItem[];
  onClearAll: () => void;
  clearAllLabel: string;
}) {
  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
      {items.map((item) => (
        <FilterChip
          key={item.key}
          label={`${item.label}: ${item.value}`}
          active
          onClear={item.onClear}
          clearLabel={`${item.label}: ${item.value}`}
        />
      ))}
      <button
        type="button"
        onClick={onClearAll}
        className="px-2 py-1 rounded-md text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--error-text)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        {clearAllLabel}
      </button>
    </div>
  );
}

export interface DataPaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
  locale: 'ar' | 'en';
}

function buildPageNumbers(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function DataPagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [15, 25, 50, 100],
  locale,
}: DataPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);
  const isRtl = locale === 'ar';
  const pageNumbers = buildPageNumbers(safePage, totalPages);

  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;
  const FirstIcon = isRtl ? ChevronsRight : ChevronsLeft;
  const LastIcon = isRtl ? ChevronsLeft : ChevronsRight;

  return (
    <div className="crm-data-pagination flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 text-xs text-[var(--muted-foreground)] shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono-tech tabular-nums">
          {locale === 'ar'
            ? `عرض ${formatNumber(startIdx)}–${formatNumber(endIdx)} من ${formatNumber(totalItems)}`
            : `Showing ${formatNumber(startIdx)}–${formatNumber(endIdx)} of ${formatNumber(totalItems)}`}
        </span>

        {onPageSizeChange && (
          <div className="flex items-center gap-1.5">
            <span className="text-2xs">{locale === 'ar' ? 'الصفوف:' : 'Rows:'}</span>
            <Select
              className="h-8 w-20 text-xs"
              value={String(pageSize)}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label={locale === 'ar' ? 'عدد الصفوف في الصفحة' : 'Rows per page'}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label={locale === 'ar' ? 'الصفحة الأولى' : 'First page'}
          title={locale === 'ar' ? 'الصفحة الأولى' : 'First page'}
        >
          <FirstIcon className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="h-8 px-2.5"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <PrevIcon className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{locale === 'ar' ? 'السابق' : 'Prev'}</span>
        </Button>

        <div className="hidden sm:flex items-center gap-1 px-1">
          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`el-${idx}`} className="px-1.5 text-[var(--muted-foreground)]">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={cn(
                  'h-8 min-w-[var(--control-min-width-xs)] px-2 rounded-lg text-xs font-mono-tech tabular-nums transition-colors cursor-pointer',
                  item === safePage
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)]',
                )}
              >
                {formatNumber(item)}
              </button>
            ),
          )}
        </div>

        <span className="sm:hidden px-2 font-mono-tech tabular-nums text-[var(--foreground)]">
          {formatNumber(safePage)} / {formatNumber(totalPages)}
        </span>

        <Button
          variant="secondary"
          size="sm"
          className="h-8 px-2.5"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          <span className="hidden sm:inline">{locale === 'ar' ? 'التالي' : 'Next'}</span>
          <NextIcon className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label={locale === 'ar' ? 'الصفحة الأخيرة' : 'Last page'}
          title={locale === 'ar' ? 'الصفحة الأخيرة' : 'Last page'}
        >
          <LastIcon className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
