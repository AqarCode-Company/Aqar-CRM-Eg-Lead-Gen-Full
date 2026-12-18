import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { LEGAL, LEGAL_LINKS } from '../../legal/legalConfig';
import { ShellBrand, ShellFrame } from './ShellFrame';

/**
 * The shell for the public pages: privacy policy, terms of use, data deletion.
 *
 * These pages are read by people with no account at all — a Meta reviewer, a visitor following a
 * deletion link — so this shell is deliberately outside AuthProvider. It renders the same frame as
 * the product (sidebar, header, footer) from the same primitives, which is the whole point: the
 * legal pages used to be a bare column with no chrome, and they read like a different site.
 *
 * There is no session here, so the sidebar carries the legal navigation and a way into the app
 * instead of the workspace routes. Nothing on this path can redirect to a login.
 */
export function PublicShell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div dir="rtl">
      <ShellFrame
        skipLabel="تخطَّ إلى المحتوى"
        sidebar={
          <>
            {menuOpen && <div className="crm-shell-scrim" onClick={() => setMenuOpen(false)} />}
            <aside
              id="crm-public-navigation"
              aria-label="صفحات الموقع"
              data-open={menuOpen}
              className={`crm-shell-sidebar ${
                menuOpen
                  ? 'w-64 translate-x-0'
                  : '-translate-x-full rtl:translate-x-full lg:translate-x-0 rtl:lg:translate-x-0'
              } lg:w-[var(--sidebar-width)]`}
            >
              <nav className="crm-shell-nav">
                <div className="crm-shell-brand-row">
                  <ShellBrand name={LEGAL.product} tagline={LEGAL.brand} />
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    aria-label="إغلاق القائمة"
                    className="ms-auto grid size-7 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <div className="crm-shell-nav-body">
                  <div className="crm-shell-nav-group">
                    <p className="crm-shell-nav-title">صفحات الموقع</p>
                    <ul>
                      {LEGAL_LINKS.map((link) => (
                        <li key={link.href}>
                          <a
                            href={link.href}
                            aria-current={
                              typeof window !== 'undefined' &&
                              window.location.pathname.replace(/\/+$/, '') === link.href
                                ? 'page'
                                : undefined
                            }
                            className="crm-shell-nav-link"
                          >
                            {link.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="crm-shell-nav-group">
                    <p className="crm-shell-nav-title">التطبيق</p>
                    <ul>
                      <li>
                        <a href="/" className="crm-shell-nav-link">
                          فتح لوحة العمل
                        </a>
                      </li>
                    </ul>
                  </div>
                </div>
              </nav>
            </aside>
          </>
        }
        header={
          <>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="فتح القائمة"
              aria-expanded={menuOpen}
              aria-controls="crm-public-navigation"
              className="grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
            >
              <Menu className="size-4" />
            </button>
            <span className="crm-shell-header-title">{LEGAL.product}</span>
            <a href="/" className="crm-shell-header-action">
              فتح التطبيق
            </a>
          </>
        }
      >
        {children}
      </ShellFrame>
    </div>
  );
}
