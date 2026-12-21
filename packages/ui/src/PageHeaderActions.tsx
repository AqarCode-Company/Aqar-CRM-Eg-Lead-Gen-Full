import React from 'react';
import { cn } from '@aqar/shared-utils';

/**
 * The action row of a page header.
 *
 * One row, one gap, one wrapping rule, in both directions: the primitives.css class is a
 * flex row with `flex-wrap` and the shared gap, so it flows with the document direction
 * (primary ends at the end of the reading direction, in Arabic and in English) and drops
 * to a second line instead of pushing the header sideways when the viewport is narrow.
 *
 * The order is deliberate. Anything passed as `children` comes first (a view switcher or a
 * filter that belongs with the title), then `secondary`, then `primary`, then `overflow`.
 * On a phone the row wraps in that order, so the primary action is the last thing in the
 * block, which is where a thumb and a reading order expect it.
 *
 * The components here are the app's own: Button, IconButton, SegmentedControl,
 * DropdownMenu. This row arranges them and adds nothing to them, and it never adds a
 * control the shell already owns.
 */
export interface PageHeaderActionsProps {
  /** The one primary action of the screen, if it has one. */
  primary?: React.ReactNode;
  /** Secondary actions, in the order they should be read. */
  secondary?: React.ReactNode;
  /** A menu of less-used actions, kept at the end of the row. */
  overflow?: React.ReactNode;
  className?: string;
  /** View switchers, filters and other controls that sit with the actions. */
  children?: React.ReactNode;
}

export function PageHeaderActions({
  primary,
  secondary,
  overflow,
  className = '',
  children,
}: PageHeaderActionsProps) {
  return (
    <div className={cn('crm-page-actions', className)}>
      {children}
      {secondary}
      {primary}
      {overflow}
    </div>
  );
}
