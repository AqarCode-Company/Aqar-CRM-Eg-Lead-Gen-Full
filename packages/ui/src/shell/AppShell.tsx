'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType, ElementType, ReactNode } from 'react';
import { ArrowRight, ChevronRight, Menu, Plus, X } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { ShellBrand, ShellFrame } from './ShellFrame';
import { ShellCommandPalette, SHELL_PALETTE_ID, type ShellPaletteItem } from './ShellCommandPalette';
import { ShellLocaleSwitch } from './ShellLocaleSwitch';
import { ShellNotifications, type ShellNotificationSnapshot } from './ShellNotifications';
import type { ThemeMode } from './theme';
import { ShellQuickAdd } from './ShellQuickAdd';
import { ShellScope } from './ShellScope';
import type { ScopeOptions } from './ScopeFields';
import { ShellSearchTrigger } from './ShellSearchTrigger';
import { ShellSignOut } from './ShellSignOut';
import { ShellThemeToggle } from './ShellThemeToggle';
import { Tooltip } from '../Tooltip';
import { useFocusTrap } from '../useFocusTrap';

/**
 * The signed-in shell: the one header, sidebar and footer every application renders.
 *
 * The header's controls are the shell's, not the host's: a search trigger, a reminders bell, a theme
 * switch and a quick add in the header, and the signed-in identity, the language switch and sign out
 * in the sidebar footer. A host supplies only what it alone can know:
 *   - `owner` and `onSignOut` - the session;
 *   - `palette.extraItems` and `palette.onQueryChange` - its own search results;
 *   - `notifications` - its reminders, if it has a source for them;
 *   - `quickAdd` - its create action, if it has one.
 * A control whose data a host does not have is not rendered, rather than rendered empty: a bell
 * that can only ever say "nothing due" is worse than no bell.
 *
 * `headerSearch`, `headerActions` and `sidebarActions` remain as escape hatches for a control that
 * is genuinely one application's, and the seven hosts pass none of them - a host that fills them is
 * forking the header, which is the drift this module exists to prevent.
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
  /**
   * The item belongs in the list but cannot be followed, because the application that answers it
   * has no URL configured in this deployment. Rendered as a disabled row rather than a dead link.
   */
  unavailable?: boolean;
}

/**
 * What turns a group into one application's section: its name in the list, whether it is the
 * application the reader is in, and where its title goes.
 *
 * A section without `section` is a plain group, which is what a host that builds its own
 * navigation still gets.
 */
export interface ShellNavSection {
  /** The application slug this section belongs to. */
  app: string;
  /** True for the application rendering the shell: its section opens by default. */
  current: boolean;
  /** Where the title navigates - the application's first route. Omitted when nothing resolves. */
  href?: string;
  /** True when following the title leaves this application. */
  external?: boolean;
  /** False when the application has no configured URL, so its links cannot be followed. */
  reachable: boolean;
}

export interface ShellNavGroup {
  title: string;
  items: ShellNavItem[];
  /** Present when this group is one application's section rather than a plain list. */
  section?: ShellNavSection;
}

export interface ShellLabels {
  skipToContent: string;
  navigation: string;
  openNavigation: string;
  closeNavigation: string;
  collapseSidebar: string;
  expandSidebar: string;
}

/** The host's own rows in the command palette: search results, an action. */
export interface ShellPaletteOptions {
  extraItems?: ShellPaletteItem[];
  loading?: boolean;
  loadingLabel?: string;
  onQueryChange?: (query: string) => void;
}

/** The host's reminders. Omit it and the shell renders no bell. */
export interface ShellNotificationsOptions {
  snapshot: ShellNotificationSnapshot | null;
  loading: boolean;
  error: boolean;
  onViewAll: () => void;
  /** Who the reminders belong to, shown under the panel's title. */
  identity?: string;
}

export interface AppShellProps {
  brand: { name: string; tagline?: string };
  navGroups: ShellNavGroup[];
  /** The `ShellNavItem.id` of the current screen, when the host does not set `active` itself. */
  activeHref?: string;
  /** The current screen's name, shown in the header's trail. */
  title: string;
  labels: ShellLabels;
  /** Who is signed in, for the sidebar footer and the header trail. Omit for a shell with no session. */
  owner?: { name?: string; detail?: string };
  /** Sign out, rendered in the sidebar footer. Omit it and the shell renders no sign-out control. */
  onSignOut?: () => void;
  /** The search trigger and the palette. On by default; `false` for a host with no navigation to search. */
  search?: boolean;
  /** The host's own palette rows and its query callback. */
  palette?: ShellPaletteOptions;
  /** Where a palette row that is a route should navigate. Defaults to a full page load. */
  onNavigate?: (href: string) => void;
  /** The theme switch. On by default: every host renders both palettes. */
  theme?: boolean;
  /** The theme the request carried in its cookie, so the first client render agrees with the server. */
  initialTheme?: ThemeMode;
  /** The one primary action in the header. Omit it and the shell renders no quick add. */
  quickAdd?: { label: string; onSelect: () => void };
  /** The reminders bell. Omit it and the shell renders no bell. */
  notifications?: ShellNotificationsOptions;
  /** The market and place in force. Omit it and the shell renders no picker. */
  scope?: { load: (() => Promise<ScopeOptions>) | null };
  /** The language switch in the sidebar footer. On by default. */
  localeSwitch?: boolean;
  /** Escape hatch: a search trigger of the host's own instead of the shell's. */
  headerSearch?: ReactNode;
  /** Escape hatch: extra header controls, after the shell's own. */
  headerActions?: ReactNode;
  /** Escape hatch: extra sidebar footer controls, after the shell's own. */
  sidebarActions?: ReactNode;
  /** The footer row. On by default: the app shell has always rendered it. */
  footer?: boolean;
  linkComponent?: ElementType;
  /** Where the collapsed state is remembered. Distinct per application. */
  collapseKey?: string;
  /** Where the open and closed sections are remembered for the session. */
  sectionsKey?: string;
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

/**
 * Which sections the reader has opened or closed, remembered for the session.
 *
 * The memory is a session one on purpose: a section someone opened to look at another application
 * is a detour, not a preference, and it should not still be open a week later. Navigating between
 * applications is a full page load here, so the record has to outlive the document to survive it.
 */
function readSections(key: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'),
    );
  } catch {
    return {};
  }
}

export function AppShell({
  brand,
  navGroups,
  activeHref,
  title,
  labels,
  owner,
  onSignOut,
  search = true,
  palette,
  onNavigate,
  theme = true,
  initialTheme,
  quickAdd,
  notifications,
  scope,
  localeSwitch = true,
  headerSearch,
  headerActions,
  sidebarActions,
  footer = true,
  linkComponent,
  collapseKey = 'aqar.sidebar.collapsed',
  sectionsKey = 'aqar.sidebar.sections',
  mainId = 'crm-main',
  children,
}: AppShellProps) {
  const { t, locale } = useI18n();
  const Link: ElementType = linkComponent ?? 'a';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const menuButtonRef = useRef<HTMLElement | null>(null);
  const mobileNavigationRef = useFocusTrap<HTMLElement>(mobileMenuOpen, menuButtonRef);
  const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsed(collapseKey));
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => readSections(sectionsKey));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(sectionsKey, JSON.stringify(openSections));
    } catch {
      /* a blocked storage API must not break the shell */
    }
  }, [sectionsKey, openSections]);

  /**
   * A section's state is the reader's if they have touched it, and the default otherwise: the
   * application they are in is open, every other application is closed.
   */
  const sectionOpen = (section: ShellNavSection): boolean => openSections[section.app] ?? section.current;
  const toggleSection = (section: ShellNavSection) =>
    setOpenSections((current) => ({ ...current, [section.app]: !(current[section.app] ?? section.current) }));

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

  // Cmd/Ctrl+K opens the palette.
  useEffect(() => {
    if (!search) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setMobileMenuOpen(false);
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [search]);

  const closePalette = useMemo(() => () => setPaletteOpen(false), []);

  // Every screen the sidebar lists is in the palette, plus the host's own rows, plus quick add.
  const paletteItems: ShellPaletteItem[] = [
    ...(palette?.extraItems ?? []),
    ...navGroups.flatMap((group) =>
      group.items.map((item) => ({
        id: `nav-${item.id}`,
        label: item.label,
        group: group.title,
        icon: item.icon,
        onSelect: () => {
          if (item.onSelect) {
            item.onSelect();
          } else if (item.href) {
            (onNavigate ?? ((href: string) => window.location.assign(href)))(item.href);
          }
        },
      })),
    ),
    ...(quickAdd
      ? [{ id: 'quick-add', label: quickAdd.label, group: t('common.add'), icon: Plus, onSelect: quickAdd.onSelect }]
      : []),
  ];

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
          className="ms-auto grid size-8 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="crm-shell-nav-body">
        {navGroups.map((group) => {
          const section = group.section;
          const open = section ? sectionOpen(section) : true;
          // Another application is another build, so its links load the page instead of the router.
          const SectionLink: ElementType = section?.external ? 'a' : Link;
          const listId = section ? `${mainId}-section-${section.app}` : undefined;
          const titleId = section ? `${listId}-title` : undefined;
          return (
          <div key={section?.app ?? group.title} className="crm-shell-nav-group">
            {isCollapsed ? (
              <div className="mx-2 my-1 h-px bg-[color-mix(in_oklab,var(--border)_50%,transparent)]" />
            ) : section ? (
              /*
               * An application's section: its name, which goes to the application's first route,
               * and a disclosure beside it that opens and closes the list without navigating. The
               * two are siblings, so the chevron is its own control with its own focus stop rather
               * than something nested inside the link.
               */
              <div className="flex items-center gap-1">
                {section.href && section.reachable ? (
                  <SectionLink
                    href={section.href}
                    id={titleId}
                    aria-current={section.current ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`crm-shell-nav-title min-w-0 flex-1 truncate rounded-lg px-1 py-1 outline-none hover:text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                      section.current ? 'text-[var(--foreground)]' : ''
                    }`}
                  >
                    {group.title}
                  </SectionLink>
                ) : (
                  <span
                    id={titleId}
                    aria-disabled="true"
                    title={t('nav.unavailable')}
                    className="crm-shell-nav-title min-w-0 flex-1 cursor-not-allowed truncate px-1 py-1 opacity-60"
                  >
                    {group.title}
                  </span>
                )}
                {group.items.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(section)}
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-label={`${group.title} · ${open ? t('nav.collapseSection') : t('nav.expandSection')}`}
                    className="grid size-6 shrink-0 place-items-center rounded-md text-[var(--muted-foreground)] outline-none transition-colors hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    {/* An arrow, and it turns: pointing at the section's items when they are open and
                        along the reading direction when they are closed. Not a chevron and not a
                        static glyph, so the state is readable from the control itself. */}
                    <ArrowRight
                      aria-hidden="true"
                      data-section-arrow={open ? 'open' : 'closed'}
                      className={`size-3.5 transition-transform duration-150 ${open ? 'rotate-90' : 'rtl:rotate-180'}`}
                    />
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="crm-shell-nav-title">{group.title}</p>
            )}
            <ul
              id={listId}
              aria-labelledby={section ? titleId : undefined}
              hidden={!open}
              className="space-y-1"
            >
              {group.items.map((item) => {
                const active = item.active ?? item.id === activeHref;
                const Icon = item.icon;
                const ItemLink: ElementType = item.externalApp ? 'a' : Link;
                const body = (
                  <>
                    {Icon ? (
                      <Icon className={`size-4 shrink-0 ${active ? 'text-[var(--primary-text)]' : ''}`} />
                    ) : null}
                    {!isCollapsed && <span className="truncate text-sm font-medium">{item.label}</span>}
                  </>
                );
                const className = `flex items-center rounded-xl transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--sidebar)] ${
                  isCollapsed ? 'mx-auto size-8 justify-center' : 'w-full gap-3 px-3 py-2'
                } ${
                  active
                    ? 'bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] text-[var(--accent-text-strong)] ring-1 ring-[color-mix(in_oklab,var(--primary)_20%,transparent)]'
                    : 'text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]'
                }`;
                const rendered = item.unavailable ? (
                  // Shown, not linked: the application that answers this route has no URL in this
                  // deployment, so the row says so instead of sending the reader to a dead host.
                  <span
                    aria-disabled="true"
                    title={t('nav.unavailable')}
                    className={`${className} cursor-not-allowed opacity-60`}
                  >
                    {body}
                    {!isCollapsed && <span className="sr-only">{t('nav.unavailable')}</span>}
                  </span>
                ) : item.href ? (
                  <ItemLink
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={className}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {body}
                  </ItemLink>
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
          );
        })}
      </div>

      {(owner || sidebarActions || localeSwitch || onSignOut) && (
        <div className="shrink-0 border-t border-[color-mix(in_oklab,var(--border)_60%,transparent)] p-2">
          {!isCollapsed && owner ? (
            <div className="mb-2 px-1">
              <div className="truncate text-sm font-medium text-[var(--foreground)]">{owner.name}</div>
              {owner.detail ? (
                // An address reads left to right in both languages, so a long one loses its end, not its start.
                <div dir="ltr" title={owner.detail} className="truncate text-2xs text-[var(--muted-foreground)] rtl:text-end">
                  {owner.detail}
                </div>
              ) : null}
            </div>
          ) : null}
          {localeSwitch || onSignOut || sidebarActions ? (
            <div className={`flex items-center gap-2 ${isCollapsed ? 'flex-col' : ''}`}>
              {localeSwitch ? <ShellLocaleSwitch /> : null}
              {onSignOut ? <ShellSignOut onSignOut={onSignOut} /> : null}
              {sidebarActions}
            </div>
          ) : null}
        </div>
      )}
    </nav>
  );

  return (
    <>
      <ShellFrame
        footer={footer}
        locale={locale}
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

            {headerSearch ??
              (search ? (
                <ShellSearchTrigger
                  label={t('app.searchTrigger')}
                  open={paletteOpen}
                  onOpen={() => setPaletteOpen(true)}
                  controlsId={SHELL_PALETTE_ID}
                />
              ) : null)}

            <div className="hidden min-w-0 flex-1 items-center gap-2 ps-2 text-sm text-[var(--muted-foreground)] md:flex">
              {owner?.name ? (
                <>
                  <span className="max-w-36 truncate font-medium text-[var(--foreground)]">{owner.name}</span>
                  <ChevronRight className="size-3 shrink-0" />
                </>
              ) : null}
              <span className="truncate">{title}</span>
            </div>

            {scope || notifications || theme || quickAdd || headerActions ? (
              <div className="flex shrink-0 items-center gap-2">
                {scope ? <ShellScope load={scope.load} /> : null}
                {notifications ? (
                  <ShellNotifications
                    snapshot={notifications.snapshot}
                    loading={notifications.loading}
                    error={notifications.error}
                    onViewAll={notifications.onViewAll}
                    identity={notifications.identity}
                  />
                ) : null}
                {theme ? <ShellThemeToggle initialTheme={initialTheme} /> : null}
                {quickAdd ? <ShellQuickAdd label={quickAdd.label} onSelect={quickAdd.onSelect} /> : null}
                {headerActions}
              </div>
            ) : null}
          </>
        }
      >
        <div className="crm-route-content min-w-0">{children}</div>
      </ShellFrame>

      {search ? (
        <ShellCommandPalette
          open={paletteOpen}
          onClose={closePalette}
          items={paletteItems}
          title={t('app.paletteTitle')}
          placeholder={t('app.searchTrigger')}
          emptyLabel={t('app.paletteEmpty')}
          loading={palette?.loading ?? false}
          loadingLabel={palette?.loadingLabel ?? t('common.loading')}
          onQueryChange={palette?.onQueryChange}
        />
      ) : null}
    </>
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
