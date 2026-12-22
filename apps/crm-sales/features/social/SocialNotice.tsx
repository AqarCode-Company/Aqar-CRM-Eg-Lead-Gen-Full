import { cn } from '@aqar/shared-utils';

/**
 * One status line for the social screens: error, warning, or success.
 *
 * It is a block, not an inline span, so the gap between it and the card below is the same
 * everywhere and it can never sit on top of a heading. The padding and the radius come from the
 * same tokens the cards use.
 */
export function SocialNotice({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'warning';
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-[var(--radius-card)] border px-[var(--space-3)] py-[var(--space-2)] text-xs font-medium',
        tone === 'error'
          ? 'border-[var(--error)]/40 bg-[var(--error-muted)] text-[var(--error-text)]'
          : tone === 'warning'
            ? 'border-[var(--warning)]/40 bg-[var(--warning-muted)] text-[var(--warning-text)]'
            : 'border-[var(--success)]/40 bg-[var(--success-muted)] text-[var(--success-text)]',
      )}
    >
      <span className="whitespace-normal break-words">{children}</span>
    </div>
  );
}
