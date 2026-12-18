import { LEGAL } from './legalConfig';
import { PublicShell } from '../components/layout/PublicShell';

/**
 * The page frame for the public pages.
 *
 * They sit in the product's own shell — sidebar, header, footer — from the public layout, which is
 * outside AuthProvider on purpose: Meta's reviewer, a visitor and the person following a deletion
 * link all land here with no account, and nothing on this path can put a login in front of them.
 */
export function LegalShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <PublicShell>
      <div className="crm-legal-page">
        <h1 className="crm-legal-title">{title}</h1>
        <p className="crm-legal-updated">آخر تحديث: {LEGAL.updated}</p>
      </div>
      <div className="crm-legal-body">{children}</div>
    </PublicShell>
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
        <a className="text-[var(--accent-text)]" href={`mailto:${LEGAL.supportEmail}`}>
          {LEGAL.supportEmail}
        </a>
        .
      </p>
    </LegalSection>
  );
}
