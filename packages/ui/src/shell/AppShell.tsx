'use client';
import { useEffect, useRef, useState } from 'react';
import type { ComponentType, ElementType, ReactNode } from 'react';
import { ChevronRight, Menu, X } from 'lucide-react';
import { ShellBrand, ShellFrame } from './ShellFrame';
import { Tooltip } from '../Tooltip';
import { useFocusTrap } from '../useFocusTrap';

/**
 * The signed-in shell: the one header, sidebar and footer every application renders.
 *
 * It was written inside the legacy app (`src/components/layout/AppShell.tsx`) and every screen
 * that moved to `apps/` left it behind, so seven applications rendered their content with no
 * chrome at all. This is that shell, lifted out unchanged: the same class strings, the same
 * regions, the same mobile drawer contract, the same skip link.
 *
 * What differs between applications is a parameter, not a second copy:
 *   - `brand`, `navGroups`, `title`, `owner` and the labels are the application's own;
 *   - `headerSearch`, `headerActions` and `sidebarActions` are slots, because one application's
 *     header carries a command palette, a notification panel, a theme switch and a quick-add, and
 *     another's carries a language switch and nothing else;
 *   - `linkComponent` lets a router own the navigation: the shell renders an `<a>` unless the host
 *     hands it its own link, and a navigation that is a callback renders a `<button>`.
 *
 * The shell owns nothing else: no data, no session, no route table. A host that has those keeps
 * them and passes the result in, which is what keeps this component out of every application's
 * service layer.
 */

export interface ShellNavItem {
  /** The value `activeHref` is compared against, so the host decides what "here" means. */
  id: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  /** A route. Rendered as `linkComponent`, an `<a>` by default. */
  href?: string;
  /** A callback instead of a route, for a host whose navigation is state rather than a URL. */
  onSelect?: () => void;
  /** Set by the navigation table when this item is the screen the reader is on. */
  active?: boolean;
  /** The application this item links to, when it is not the one rendering it. */
  externalApp?: string;
}

export interface ShellNavGroup {
  title: string;
  items: ShellNavItem[];
}

export interface ShellLabels {
  skipToContent: string;
  navigation: string;
  openNavigation: string;
  closeNavigation: string;
  collapseSidebar: string;
  expandSidebar: string;
}

export interface AppShellProps {
  brand: { name: string; tagline?: string };
  navGroups: ShellNavGroup[];
  /** The `ShellNavItem.id` of the current screen, when the host does not set `active` itself. */
  activeHref?: string;
  /** The current screen's name, shown in the header's trail. */
  title: string;
  labels: ShellLabels;
  /** Who is signed in, for the sidebar footer. Omit for a shell with no session. */
  owner?: { name?: string; detail?: string };
  /** The search or palette trigger, if the host has one. */
  headerSearch?: ReactNode;
  /** The host's own header controls: notifications, theme, a primary action. */
  headerActions?: ReactNode;
  /** The host's own sidebar footer controls: language, sign out. */
  sidebarActions?: ReactNode;
  /** The footer row. On by default: the app shell has always rendered it. */
  footer?: boolean;
  linkComponent?: ElementType;
  /** Where the collapsed state is remembered. Distinct per application. */
  collapseKey?: string;
  mainId?: string;
  children: ReactNode;
}

function readCollapsed(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

export function AppShell({
  brand,
  navGroups,
  activeHref,
  title,
  labels,
  owner,
  headerSearch,
  headerActions,
  sidebarActions,
  footer = true,
  linkComponent,
  collapseKey = 'aqar.sidebar.collapsed',
  mainId = 'crm-main',
  children,
}: AppShellProps) {
  const Link: ElementType = linkComponent ?? 'a';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLElement | null>(null);
  const mobileNavigationRef = useFocusTrap<HTMLElement>(mobileMenuOpen, menuButtonRef);
  const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsed(collapseKey));

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(collapseKey, String(collapsed));
    } catch {
      /* a blocked storage API must not break the shell */
    }
  }, [collapseKey, collapsed]);

  // The drawer closes on navigation, like the reference app.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeHref]);

  const sidebarContent = (isCollapsed: boolean) => (
    <nav aria-label={labels.navigation} className="crm-shell-nav">
      {/* Brand lockup: the shared one, so the public pages cannot drift into a second lockup. */}
      <div className="crm-shell-brand-row">
        <ShellBrand
          name={brand.name}
          tagline={isCollapsed ? undefined : brand.tagline}
          compact={isCollapsed}
        />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={labels.closeNavigation}
          className="ms-auto grid size-7 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="crm-shell-nav-body">
        {navGroups.map((group) => (
          <div key={group.title} className="crm-shell-nav-group">
            {isCollapsed ? (
              <div className="mx-2 my-1 h-px bg-[color-mix(in_oklab,var(--border)_50%,transparent)]" />
            ) : (
              <p className="crm-shell-nav-title">{group.title}</p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = item.active ?? item.id === activeHref;
                const Icon = item.icon;
                const body = (
                  <>
                    {Icon ? (
                      <Icon className={`size-4 shrink-0 ${active ? 'text-[var(--primary-text)]' : ''}`} />
                    ) : null}
                    {!isCollapsed && <span className="truncate text-sm font-medium">{item.label}</span>}
                  </>
                );
                const className = `flex items-center rounded-xl transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--sidebar)] ${
                  isCollapsed ? 'mx-auto size-9 justify-center' : 'w-full gap-2.5 px-3 py-2'
                } ${
                  active
                    ? 'bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] text-[var(--accent-text-strong)] ring-1 ring-[color-mix(in_oklab,var(--primary)_20%,transparent)]'
                    : 'text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]'
                }`;
                const rendered = item.href ? (
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={className}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {body}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      item.onSelect?.();
                      setMobileMenuOpen(false);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={className}
                  >
                    {body}
                  </button>
                );
                return (
                  <li key={item.id}>
                    {isCollapsed ? (
                      <Tooltip label={item.label} side="right">
                        {rendered}
                      </Tooltip>
                    ) : (
                      rendered
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {(owner || sidebarActions) && (
        <div className="shrink-0 border-t border-[color-mix(in_oklab,var(--border)_60%,transparent)] p-2">
          {!isCollapsed && owner ? (
            <div className="mb-2 px-1">
              <div className="truncate text-xs font-medium text-[var(--foreground)]">{owner.name}</div>
              {owner.detail ? (
                <div className="truncate font-mono-tech text-3xs text-[var(--muted-foreground)]">
                  {owner.detail}
                </div>
              ) : null}
            </div>
          ) : null}
          {sidebarActions ? (
            <div className={`flex items-center gap-1.5 ${isCollapsed ? 'flex-col' : ''}`}>
              {sidebarActions}
            </div>
          ) : null}
        </div>
      )}
    </nav>
  );

  return (
    <ShellFrame
      footer={footer}
      skipLabel={labels.skipToContent}
      mainId={mainId}
      sidebar={
        <>
          {/* Phones and tablets: the sidebar is a drawer over a scrim, and it closes on
              navigation or Escape. From lg up it is a column of the shell. */}
          {mobileMenuOpen && (
            <div className="crm-shell-scrim" onClick={() => setMobileMenuOpen(false)} />
          )}
          <aside
            id={`${mainId}-navigation`}
            ref={mobileNavigationRef}
            role={mobileMenuOpen ? 'dialog' : undefined}
            aria-label={labels.navigation}
            aria-modal={mobileMenuOpen || undefined}
            tabIndex={-1}
            data-print="hide"
            className={`crm-shell-sidebar ${
              collapsed ? 'lg:w-[var(--sidebar-width-collapsed)]' : 'lg:w-[var(--sidebar-width)]'
            } ${
              mobileMenuOpen
                ? 'w-64 translate-x-0'
                : '-translate-x-full rtl:translate-x-full lg:translate-x-0 rtl:lg:translate-x-0'
            } ${mobileMenuOpen ? '' : 'crm-shell-sidebar-closed'}`}
          >
            {sidebarContent(collapsed)}
          </aside>
        </>
      }
      header={
        <>
          <div className="flex shrink-0 items-center gap-2">
            <Tooltip label={labels.openNavigation} side="bottom">
              <button
                type="button"
                ref={(node) => {
                  menuButtonRef.current = node;
                }}
                onClick={() => setMobileMenuOpen(true)}
                aria-label={labels.openNavigation}
                aria-haspopup="dialog"
                aria-expanded={mobileMenuOpen}
                aria-controls={`${mainId}-navigation`}
                className="grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
              >
                <Menu className="size-4" />
              </button>
            </Tooltip>
            <Tooltip
              label={collapsed ? labels.expandSidebar : labels.collapseSidebar}
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setCollapsed((current) => !current)}
                aria-label={collapsed ? labels.expandSidebar : labels.collapseSidebar}
                className="hidden size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:grid"
              >
                <Menu className="size-4" />
              </button>
            </Tooltip>
          </div>

          {headerSearch}

          <div className="hidden min-w-0 flex-1 items-center gap-2 ps-2 text-xs text-[var(--muted-foreground)] md:flex">
            {owner?.name ? (
              <>
                <span className="max-w-36 truncate font-medium text-[var(--foreground)]">{owner.name}</span>
                <ChevronRight className="size-3 shrink-0" />
              </>
            ) : null}
            <span className="truncate">{title}</span>
          </div>

          {headerActions ? <div className="flex shrink-0 items-center gap-1.5">{headerActions}</div> : null}
        </>
      }
    >
      <div className="crm-route-content min-w-0">{children}</div>
    </ShellFrame>
  );
}

/**
 * The shell's own labels, read from the shared dictionaries.
 *
 * Seven applications render this shell, so the seven strings it needs are mapped in one place
 * rather than retyped per host; a host with its own wording passes `labels` itself.
 */
export function shellLabels(t: (path: string) => string): ShellLabels {
  return {
    skipToContent: t('app.skipToContent'),
    navigation: t('nav.mainNavigation'),
    openNavigation: t('app.openNavigation'),
    closeNavigation: t('app.closeNavigation'),
    collapseSidebar: t('app.collapseSidebar'),
    expandSidebar: t('app.expandSidebar'),
  };
}
