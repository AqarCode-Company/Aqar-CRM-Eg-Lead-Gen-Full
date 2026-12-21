import type { LucideIcon } from 'lucide-react';

/**
 * The reference app's tab primitive (Dev-Studio-Full, `components/layout/tab-nav.tsx`).
 *
 * It is not an underline strip: the tabs sit in a rounded tray with a hairline
 * border, and the active tab is a raised pill on the background colour. The tray
 * scrolls horizontally on a phone with the small edge spacers the reference uses,
 * so the first and last pill never sit flush against the screen edge.
 *
 * Kept behaviourally identical, with two additions the reference leaves implicit:
 * real `tablist`/`tab` semantics and arrow-key navigation, both RTL aware.
 */
export interface TabNavItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Count badge; hidden when null, undefined or 0, as in the reference. */
  badge?: number | string | null;
}

export function TabNav({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
  className = '',
}: {
  tabs: TabNavItem[];
  activeTab: string;
  onChange: (id: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const move = (direction: 1 | -1) => {
    const index = tabs.findIndex((tab) => tab.id === activeTab);
    const next = (index + direction + tabs.length) % tabs.length;
    const nextTab = tabs[next];
    if (!nextTab) return;
    onChange(nextTab.id);
  };

  return (
    <div className={`w-full min-w-0 overflow-x-auto ${className}`}>
      <div className="flex w-full min-w-0 flex-wrap sm:w-max sm:flex-nowrap sm:justify-start">
        <div className="w-1 shrink-0 sm:hidden" />

        <div
          role="tablist"
          aria-label={ariaLabel}
          className="flex w-full min-w-0 flex-wrap items-center gap-1 rounded-2xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] bg-[color-mix(in_oklab,var(--muted)_40%,transparent)] p-1 sm:w-auto sm:shrink-0"
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              move(document.documentElement.dir === 'rtl' ? -1 : 1);
            } else if (event.key === 'ArrowLeft') {
              event.preventDefault();
              move(document.documentElement.dir === 'rtl' ? 1 : -1);
            }
          }}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tabnav-${tab.id}`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => onChange(tab.id)}
                className={`group flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)] ${
                  active
                    ? 'border border-[color-mix(in_oklab,var(--border)_60%,transparent)] bg-[var(--background)] text-[var(--foreground)] shadow-sm'
                    : 'border border-transparent text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--background)_60%,transparent)] hover:text-[var(--foreground)]'
                }`}
              >
                {Icon && (
                  <Icon
                    className={`size-3.5 shrink-0 transition-colors ${
                      active
                        ? 'text-[var(--primary-text)]'
                        : 'text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]'
                    }`}
                  />
                )}
                <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                {tab.badge != null && tab.badge !== 0 && (
                  <span
                    className={`min-w-4 rounded-full px-1 py-1 text-center text-3xs leading-none ${
                      active
                        ? 'bg-[color-mix(in_oklab,var(--primary)_20%,transparent)] text-[var(--accent-text-strong)]'
                        : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="w-4 shrink-0 sm:hidden" />
      </div>
    </div>
  );
}
