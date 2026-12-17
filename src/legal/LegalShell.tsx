import { LEGAL, LEGAL_LINKS } from './legalConfig';

/**
 * The shell every public page sits in.
 *
 * It is outside the app's authenticated workspace on purpose: Meta's reviewer, a visitor and the
 * person following a deletion link all land here with no account. Same tokens, same type and the
 * same spacing scale as the product, so it does not look like a different site.
 */
export function LegalShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div dir="rtl" className="flex min-h-dvh flex-col bg-[var(--canvas)] text-[var(--foreground)]">
      <header className="border-b border-[var(--border)]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-4)]">
          <a href="/" className="text-sm font-semibold text-[var(--foreground)]">
            {LEGAL.product}
          </a>
          <nav aria-label="صفحات الموقع" className="flex flex-wrap gap-[var(--space-4)]">
            {LEGAL_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="section-stack mx-auto w-full max-w-3xl flex-1 px-[var(--space-4)] py-[var(--space-8)]">
        <div className="space-y-[var(--space-2)]">
          <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
          <p className="text-xs text-[var(--muted-foreground)]">آخر تحديث: {LEGAL.updated}</p>
        </div>
        {children}
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-4)]">
          <p className="text-xs text-[var(--muted-foreground)]">
            {LEGAL.product} — {LEGAL.brand}
          </p>
          <nav aria-label="روابط قانونية" className="flex flex-wrap gap-[var(--space-4)]">
            {LEGAL_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** One titled block of prose: the heading, then its paragraphs, on the scale. */
export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-[var(--space-2)]">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="space-y-[var(--space-2)] text-sm leading-7 text-[var(--muted-foreground)]">
        {children}
      </div>
    </section>
  );
}

/** The contact block, rendered only when a real address is configured. */
export function LegalContact() {
  if (!LEGAL.supportEmail) return null;
  return (
    <LegalSection title="التواصل">
      <p>
        لأي سؤال عن هذه الصفحة أو عن بياناتك، اكتب إلى{' '}
        <a className="text-[var(--accent)]" href={`mailto:${LEGAL.supportEmail}`}>
          {LEGAL.supportEmail}
        </a>
        .
      </p>
    </LegalSection>
  );
}
