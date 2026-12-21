import React from 'react';
import { cn } from '@aqar/shared-utils';

/**
 * The one badge on a page header.
 *
 * A screen never styles a badge: it picks a tone and passes content. The box is the same
 * for every tone (height, padding, radius, type, weight) because the box is the shared
 * `crm-badge` primitive, which reads its values from tokens.css; the tone only changes the
 * colour, through the primitive's `data-tone`. That is what makes two badges on two
 * screens read as one component.
 *
 * `numeric` is for a count or a total. It keeps the same box and only switches the figures
 * to the app's tabular numerals, so a number in a badge lines up with every other number
 * on the screen.
 */
export type PageHeaderBadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/**
 * The primitive names the destructive tone `error`; the design vocabulary calls it
 * `danger`. One mapping, here, so no screen has to know the difference.
 */
const TONE_ATTRIBUTE: Record<PageHeaderBadgeTone, string | undefined> = {
  neutral: undefined,
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
};

export interface PageHeaderBadgeProps {
  /** Semantic meaning, not decoration: neutral for a count, danger for archived. */
  tone?: PageHeaderBadgeTone;
  /** An icon before the label. Sized here so every badge's icon is the same size. */
  icon?: React.ReactNode;
  /** Figures in the app's tabular numerals. Same box as a text badge. */
  numeric?: boolean;
  /** A long badge wraps instead of pushing the header sideways. */
  wrap?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function PageHeaderBadge({
  tone = 'neutral',
  icon,
  numeric = false,
  wrap = false,
  className = '',
  children,
}: PageHeaderBadgeProps) {
  return (
    <span
      className={cn(
        'crm-badge',
        numeric && 'font-mono-tech tabular-nums',
        wrap && 'max-w-full whitespace-normal break-words',
        className,
      )}
      data-tone={TONE_ATTRIBUTE[tone]}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center [&>svg]:h-[var(--space-3)] [&>svg]:w-[var(--space-3)]"
        >
          {icon}
        </span>
      )}
      <span className="min-w-0">{children}</span>
    </span>
  );
}
