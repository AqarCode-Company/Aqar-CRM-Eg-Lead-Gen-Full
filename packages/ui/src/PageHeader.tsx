import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@aqar/shared-utils';
import { PageHeaderActions } from './PageHeaderActions';

/**
 * The page header: the one content header every screen opens with.
 *
 * It is presentational on purpose. It reads no data, calls no service and knows no route;
 * a screen passes its title, its description, its badges and its own controls, and the
 * header decides how they sit. That is what makes the dashboard, a company record and the
 * settings screen look like one product: the structure, the spacing and the type come from
 * here, while each screen keeps its own words and its own buttons.
 *
 * The layout, the title and the subtitle are the shared primitives in
 * `styles/primitives.css` (`crm-page-header`, `crm-page-header-text`, `crm-page-title`,
 * `crm-page-subtitle`, `crm-page-actions`), which are built from the tokens in
 * `styles/tokens.css`. Nothing here picks a colour, a size or a spacing value of its own,
 * so the light theme and a token change reach every screen through this one file.
 *
 * Direction is the document's: no rule here is left/right, only start/end, so Arabic and
 * English get the same header mirrored, including the back affordance.
 */

export interface PageHeaderBack {
  /** The visible name of the place this goes back to. */
  label: React.ReactNode;
  /** A back button inside the app. */
  onClick?: () => void;
  /** A back link, for a screen reached by address rather than by state. */
  href?: string;
  /** The app's router link, so going back does not reload the whole application. */
  linkComponent?: React.ElementType;
}

export interface PageHeaderProps {
  /** The screen's name. The one h1 of the page. */
  title: React.ReactNode;
  /** One line under the title saying what the screen is for. */
  subtitle?: React.ReactNode;
  /**
   * The older name for `subtitle`, kept so a caller written against the previous header
   * keeps working. `subtitle` wins when a screen passes both.
   */
  description?: React.ReactNode;
  /** A small label above the title: a module, a section, a record type. */
  eyebrow?: React.ReactNode;
  /** A PageHeaderBadge, or a row of them, beside the title. */
  badge?: React.ReactNode;
  /** Contextual metadata beside the title: a count, a stage, a timestamp. */
  meta?: React.ReactNode;
  /** A breadcrumb trail above the title. */
  breadcrumbs?: React.ReactNode;
  /** The accessible name of the breadcrumb trail. */
  breadcrumbsLabel?: string;
  /** The one back affordance, instead of a screen building its own. */
  back?: PageHeaderBack;
  /** The actions of the screen: a PageHeaderActions, or the nodes for one. */
  actions?: React.ReactNode;
  /** Anything else at the end of the header row, beside the actions. */
  trailing?: React.ReactNode;
  /** Extra content under the title and description, inside the header's text column. */
  children?: React.ReactNode;
  className?: string;
}

const BACK_CLASS =
  'inline-flex items-center gap-1 rounded-sm text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]';

/** The back affordance: one shape, one label, and the arrow mirrors with the document. */
function BackAffordance({ label, onClick, href, linkComponent: LinkComponent = 'a' }: PageHeaderBack) {
  const content = (
    <>
      <ChevronLeft className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
      <span className="min-w-0 break-words">{label}</span>
    </>
  );
  if (href) {
    return (
      <LinkComponent href={href} className={BACK_CLASS}>
        {content}
      </LinkComponent>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cn(BACK_CLASS, 'cursor-pointer')}>
      {content}
    </button>
  );
}

/** True when a screen already handed us the shared action row, so we do not nest two. */
function isPageHeaderActions(node: React.ReactNode): boolean {
  return React.isValidElement(node) && node.type === PageHeaderActions;
}

export function PageHeader({
  title,
  subtitle,
  description,
  eyebrow,
  badge,
  meta,
  breadcrumbs,
  breadcrumbsLabel = 'Breadcrumb',
  back,
  actions,
  trailing,
  children,
  className = '',
}: PageHeaderProps) {
  const hasLead = Boolean(back || breadcrumbs);
  const descriptionText = subtitle ?? description;
  return (
    <header className={cn('crm-card crm-page-header', className)}>
      <div className="crm-page-header-text">
        {hasLead && (
          <div className="flex min-w-0 flex-wrap items-center gap-[var(--space-2)]">
            {back && <BackAffordance {...back} />}
            {breadcrumbs && (
              <nav aria-label={breadcrumbsLabel} className="min-w-0 text-xs text-[var(--muted-foreground)]">
                {breadcrumbs}
              </nav>
            )}
          </div>
        )}

        {eyebrow && (
          <p className="text-2xs font-semibold uppercase tracking-[var(--tracking-caps)] text-[var(--muted-foreground)]">
            {eyebrow}
          </p>
        )}

        <div className="flex min-w-0 flex-wrap items-center gap-[var(--space-2)]">
          <h1 className="crm-page-title break-words">{title}</h1>
          {badge}
          {meta && (
            <span className="min-w-0 text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
              {meta}
            </span>
          )}
        </div>

        {descriptionText && <p className="crm-page-subtitle break-words">{descriptionText}</p>}
        {children}
      </div>

      {actions &&
        (isPageHeaderActions(actions) ? actions : <PageHeaderActions>{actions}</PageHeaderActions>)}
      {trailing}
    </header>
  );
}
