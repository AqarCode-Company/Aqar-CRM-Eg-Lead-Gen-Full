import React from 'react';
import { cn } from '@aqar/shared-utils';
import { PageHeader } from './PageHeader';
import { Card } from './Primitives';
import type { PageHeaderProps } from './PageHeader';

/**
 * The page kit.
 *
 * A screen is written from these and nothing else: the page, its header, the panels,
 * the grids, the forms, the tables, the notices and the empty states all come from here,
 * and every one of them is a class from `styles/primitives.css` built on the tokens in
 * `styles/tokens.css`.
 *
 * That is the whole point: a new screen looks like the rest of the app because it uses
 * the same primitives, and nobody writes a padding, a gap, a grid or a colour in a
 * feature file. `scripts/check-style-layer.mjs` fails the build when one appears.
 */

type Tone = 'neutral' | 'success' | 'warning' | 'error' | 'info';

// =============================================================================
// The page
// =============================================================================

/**
 * The header itself lives in `components/ui/PageHeader.tsx`, the one implementation the
 * whole app uses. It is re-exported here because this is where the page kit is imported
 * from, and a screen that already imports `Page` or `Panel` from here should not need a
 * second import line for its header.
 */
export { PageHeader } from './PageHeader';
export type { PageHeaderProps, PageHeaderBack } from './PageHeader';

/** The props of a page: the header's props, which is what a page is written from. */
export type PageProps = Omit<PageHeaderProps, 'title'> & {
  title?: PageHeaderProps['title'];
  children?: React.ReactNode;
};

/**
 * A screen: its header card, then its regions, one page gap apart. `headerChildren` is the
 * header's own extra content; everything between the tags is a region of the page.
 */
export function Page({
  title,
  headerChildren,
  children,
  ...header
}: PageProps & { headerChildren?: React.ReactNode }) {
  return (
    <div className="crm-page-stack">
      {title && (
        <PageHeader {...header} title={title}>
          {headerChildren}
        </PageHeader>
      )}
      {children}
    </div>
  );
}

/** A block of a page: the same vertical rhythm the page stack uses. */
export function Section({
  children,
  className,
  ...rest
}: { children: React.ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={cn('crm-stack', className)} data-space="section">
      {children}
    </section>
  );
}

// =============================================================================
// Panels
// =============================================================================

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** A panel whose body is a table or a list that owns its own edges. */
  flush?: boolean;
  /** A panel that is a button (a selectable card). */
  onClick?: () => void;
  pressed?: boolean;
}

export function Panel({ flush, children, className, onClick, pressed, ...rest }: PanelProps) {
  const classes = cn('crm-panel', className);
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={pressed}
        className={classes}
        data-flush={flush ? 'true' : undefined}
      >
        {children}
      </button>
    );
  }
  return (
    <div className={classes} data-flush={flush ? 'true' : undefined} {...rest}>
      {children}
    </div>
  );
}

/** A surface card with the shared panel padding and inner rhythm. */
export function PanelCard(props: React.ComponentProps<typeof Card>) {
  const { className, ...rest } = props;
  return <Card {...rest} className={cn('crm-panel', className)} />;
}

/** A compact record row for activity and history lists. */
export function RecordRow({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn('crm-record-row', className)}>
      {children}
    </div>
  );
}

/** The heading row of a panel: a title, optional trailing content. */
export function PanelHeader({ children }: { children: React.ReactNode }) {
  return <div className="crm-toolbar">{children}</div>;
}

export function PanelTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="crm-panel-title">{children}</h2>;
}

export function PanelDescription({ children }: { children: React.ReactNode }) {
  return <p className="crm-page-subtitle">{children}</p>;
}

// =============================================================================
// Layout inside a panel
// =============================================================================

export type GridColumns = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * The shared tracks. The phone-first collapse and the gap live in the stylesheet, so a
 * screen only says how many columns it wants on a wide screen.
 */
export function Grid({
  columns = 2,
  density = 'comfortable',
  divider,
  className,
  children,
  ...rest
}: {
  columns?: GridColumns;
  density?: 'compact' | 'comfortable';
  divider?: 'top' | 'bottom';
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn(`crm-grid-${columns}`, className)}
      data-density={density === 'comfortable' ? undefined : density}
      data-divider={divider}
    >
      {children}
    </div>
  );
}

/** A bordered block inside a panel: a group of rows, a note, a small form. */
export function Inset({
  surface,
  tone,
  className,
  children,
  ...rest
}: {
  surface?: 'canvas' | 'muted';
  tone?: 'accent' | 'error' | 'warning';
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn('crm-inset', className)} data-surface={surface} data-tone={tone}>
      {children}
    </div>
  );
}

/** The vertical rhythm between the blocks inside a panel. */
export function Stack({
  space = 'default',
  divider,
  className,
  children,
  ...rest
}: {
  space?: 'tight' | 'default' | 'loose' | 'section';
  divider?: 'top' | 'bottom';
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn('crm-stack', className)}
      data-space={space === 'default' ? undefined : space}
      data-divider={divider}
    >
      {children}
    </div>
  );
}

/** A row: a label and its value, a set of controls, a badge and the text beside it.
 *  The gap steps are the stack's, so a screen picks a step rather than a number, and
 *  `wrap={false}` is the exception for a row that must stay on one line. */
export function Row({
  space = 'default',
  wrap = true,
  align = 'center',
  justify,
  divider,
  className,
  children,
  ...rest
}: {
  space?: 'tight' | 'default' | 'loose' | 'relaxed';
  wrap?: boolean;
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'between' | 'end';
  divider?: 'top' | 'bottom';
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn('crm-row', className)}
      data-space={space === 'default' ? undefined : space}
      data-wrap={wrap ? undefined : 'false'}
      data-align={align === 'center' ? undefined : align}
      data-justify={justify === 'start' ? undefined : justify}
      data-divider={divider}
    >
      {children}
    </div>
  );
}

/** A row of controls that wraps instead of overflowing. */
export function Toolbar({
  children,
  end,
  className,
  ...rest
}: { children: React.ReactNode; end?: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn('crm-toolbar', className)}>
      {children}
      {end && <div data-toolbar-end>{end}</div>}
    </div>
  );
}

/** A search field that takes the full width above the filters on a phone. */
export function FilterSearch({ children }: { children: React.ReactNode }) {
  return <div className="crm-filter-search">{children}</div>;
}

/** The filter row. One search, then the selects, on the shared filter tracks. */
export function FilterBar({
  search,
  children,
}: {
  search?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="crm-filter-grid">
      {search && <FilterSearch>{search}</FilterSearch>}
      {children}
    </div>
  );
}

// =============================================================================
// Notices and empty states
// =============================================================================

const ALERT_ROLE: Record<Tone, 'status' | 'alert'> = {
  neutral: 'status',
  success: 'status',
  info: 'status',
  warning: 'alert',
  error: 'alert',
};

export function Alert({
  tone = 'neutral',
  title,
  actions,
  children,
}: {
  tone?: Tone;
  title?: React.ReactNode;
  /** What the reader can do about it, such as a retry. */
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="crm-alert" data-tone={tone === 'neutral' ? undefined : tone} role={ALERT_ROLE[tone]}>
      {title && <span className="crm-alert-title">{title}</span>}
      {children}
      {actions && <div className="crm-row">{actions}</div>}
    </div>
  );
}

// =============================================================================
// Figures
// =============================================================================

/**
 * A share of a whole. The caller passes the percentage; the fill reads it as a custom
 * property, so the number never becomes a style value written by a screen.
 */
export function Meter({ value, tone = 'accent' }: { value: number; tone?: Tone | 'accent' }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="crm-meter" data-tone={tone === 'accent' || tone === 'neutral' ? undefined : tone}>
      <span
        className="crm-meter-fill"
        style={{ '--meter-value': `${clamped}%` } as React.CSSProperties}
      />
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  share,
  hint,
  note,
  tone,
  icon: Icon,
  onClick,
  pressed,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** What the figure counts, set small beside it. */
  unit?: React.ReactNode;
  share?: number;
  hint?: React.ReactNode;
  /** One quiet line under the figure that says what it means. */
  note?: React.ReactNode;
  tone?: Tone | 'accent';
  icon?: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
  pressed?: boolean;
}) {
  const body = (
    <>
      <span className="crm-stat-label">
        <span>{label}</span>
        {hint && <span>{hint}</span>}
      </span>
      <span
        className="crm-stat-value"
        data-tone={tone === 'accent' || tone === 'neutral' ? undefined : tone}
        data-text={typeof value === 'string' && value.length > 1 && !/\d/.test(value) ? 'true' : undefined}
      >
        <span>
          {value}
          {unit && <span className="crm-stat-unit"> {unit}</span>}
        </span>
        {Icon && (
          <span className="crm-icon-tile" data-size="small" data-tone={tone === 'accent' ? undefined : (tone ?? 'muted')} aria-hidden="true">
            <Icon />
          </span>
        )}
      </span>
      {note && <span className="crm-stat-note">{note}</span>}
      {typeof share === 'number' && <Meter value={share} tone={tone} />}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className="crm-stat" onClick={onClick} aria-pressed={pressed}>
        {body}
      </button>
    );
  }
  return <div className="crm-stat">{body}</div>;
}

/** Label and value pairs, in the same tracks on every screen. */
export function Meta({
  columns = 1,
  children,
}: {
  columns?: 1 | 2 | 3;
  children: React.ReactNode;
}) {
  return (
    <dl className="crm-meta" data-columns={columns === 1 ? undefined : columns}>
      {children}
    </dl>
  );
}

export function MetaItem({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="crm-meta-item">
      <dt className="crm-meta-term">{label}</dt>
      <dd className="crm-meta-value">{value}</dd>
    </div>
  );
}

// =============================================================================
// Forms
// =============================================================================

/**
 * The field rows of a form. `FormField` (Primitives) already marks each row with
 * `data-field-label`; this owns the tracks they sit on, so a form and a fact list line
 * up with every other form in the app.
 */
export function FormRows({ children, divided = false }: { children: React.ReactNode; divided?: boolean }) {
  return <div className="crm-form-rows" data-divider={divided ? 'top' : undefined}>{children}</div>;
}

/** Labelled fields side by side: two columns where there is room, one on a phone. */
export function FormGrid({ columns = 2, children }: { columns?: 2 | 3; children: React.ReactNode }) {
  return (
    <div className="crm-form-grid" data-columns={columns}>
      {children}
    </div>
  );
}

/** A label and its value, one per row, in the shared fact tracks. */
export function FactList({ children }: { children: React.ReactNode }) {
  return <div className="crm-fact-list">{children}</div>;
}

export function FactRow({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="crm-fact-row">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
