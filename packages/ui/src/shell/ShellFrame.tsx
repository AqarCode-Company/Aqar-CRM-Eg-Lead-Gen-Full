import type { ReactNode } from 'react';
import { LEGAL, LEGAL_LINKS } from '../legal/legalConfig';

/**
 * The shell frame: the one place the app's skeleton is written.
 *
 * The skeleton is a sidebar column and a content column of three rows — the header, the one
 * scrolling region, and the footer. The footer is a row of the grid, not the last child of the
 * scroller: that is what keeps it on the bottom edge of the window on a short page and out of the
 * content on a long one. Because the frame owns the footer, no screen can put it back inside the
 * scroller by accident.
 *
 * Both shells use it — the signed-in app and the public legal pages — so the chrome is written
 * once and a visitor with no account sees the same product.
 */
export function ShellFrame({
  sidebar,
  header,
  children,
  skipLabel,
  mainId = 'crm-main',
  footer = true,
  surface = 'canvas',
  locale = 'ar',
}: {
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
  skipLabel: string;
  mainId?: string;
  /** The public footer row: the product name and the three legal pages. It belongs to the
   *  public shell, where a visitor with no account needs it; the signed-in app turns it off,
   *  because the legal pages are not part of the CRM workspace. */
  footer?: boolean;
  /** `canvas` for a workspace, whose regions are cards of their own; `panel` for a page of prose,
   *  which needs a surface to sit on. */
  surface?: 'canvas' | 'panel';
  /** The language of the footer row. The public pages are written in Arabic, so that is the default. */
  locale?: 'ar' | 'en';
}) {
  return (
    <div className="crm-shell">
      {/* First focusable element on the page: the sidebar comes before the content column in DOM
          order, so the skip link has to sit here to be reachable with the first Tab. */}
      <a href={`#${mainId}`} className="crm-skip-link">
        {skipLabel}
      </a>

      {sidebar}

      <div className="crm-shell-content">
        <header className="crm-shell-header">{header}</header>

        <main id={mainId} tabIndex={-1} className="crm-shell-scroll crm-scroll-content" data-surface={surface}>
          {children}
        </main>

        {footer ? <ShellFooter locale={locale} /> : null}
      </div>
    </div>
  );
}

/**
 * The footer row: the product name and the three public pages, one thin line, on the bottom edge
 * of the window. The public pages render it; the signed-in app does not (see `footer` above).
 */
export function ShellFooter({ locale = 'ar' }: { locale?: 'ar' | 'en' }) {
  return (
    <footer className="crm-shell-footer">
      <span>{LEGAL.product}</span>
      <nav aria-label={locale === 'ar' ? 'روابط قانونية' : 'Legal links'} className="crm-shell-footer-nav">
        {LEGAL_LINKS.map((link) => (
          <a key={link.href} href={link.href}>
            {locale === 'ar' ? link.label : link.labelEn}
          </a>
        ))}
      </nav>
    </footer>
  );
}

/**
 * The brand lockup at the top of the sidebar: the filled tile and the two lines. It is one
 * component because the app and the public pages must not drift into two different lockups.
 */
export function ShellBrand({
  name,
  tagline,
  compact = false,
}: {
  name: string;
  tagline?: string;
  compact?: boolean;
}) {
  return (
    <a href="/" className="crm-shell-brand">
      <span className="crm-shell-brand-tile font-mono-tech">AC</span>
      {compact ? null : (
        <span className="crm-shell-brand-text">
          <span className="crm-shell-brand-name">{name}</span>
          {tagline ? <span className="crm-shell-brand-tagline">{tagline}</span> : null}
        </span>
      )}
    </a>
  );
}
