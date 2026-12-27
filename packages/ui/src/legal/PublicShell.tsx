'use client';
import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { LEGAL, LEGAL_LINKS } from './legalConfig';
import { ShellBrand, ShellFrame } from './ShellFrame';
import { useFocusTrap } from '../useFocusTrap';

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
  const menuButtonRef = useRef<HTMLElement | null>(null);
  const mobileNavigationRef = useFocusTrap<HTMLElement>(menuOpen, menuButtonRef);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <div dir="rtl">
      <ShellFrame
        surface="panel"
        skipLabel="تخطَّ إلى المحتوى"
        sidebar={
          <>
            {menuOpen && <div className="crm-shell-scrim" onClick={() => setMenuOpen(false)} />}
            <aside
              ref={mobileNavigationRef}
              id="crm-public-navigation"
              role={menuOpen ? 'dialog' : undefined}
              aria-modal={menuOpen ? true : undefined}
              aria-label={menuOpen ? 'قائمة صفحات الموقع' : 'صفحات الموقع'}
              tabIndex={-1}
              data-open={menuOpen}
              className={`crm-shell-sidebar ${
                menuOpen
                  ? 'w-64 translate-x-0'
                  : 'crm-shell-sidebar-closed -translate-x-full rtl:translate-x-full lg:translate-x-0 rtl:lg:translate-x-0'
              } lg:w-[var(--sidebar-width)]`}
            >
              <nav className="crm-shell-nav">
                <div className="crm-shell-brand-row">
                  <ShellBrand name={LEGAL.product} />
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
                            onClick={() => setMenuOpen(false)}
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
                        <a href="/" className="crm-shell-nav-link" onClick={() => setMenuOpen(false)}>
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
              ref={(node) => { menuButtonRef.current = node; }}
              onClick={() => setMenuOpen(true)}
              aria-label="فتح القائمة"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="crm-public-navigation"
              className="grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
            >
              <Menu className="size-4" />
            </button>
            <span className="crm-shell-header-title">{LEGAL.product}</span>
            <a href="/" className="crm-shell-header-action" onClick={() => setMenuOpen(false)}>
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
