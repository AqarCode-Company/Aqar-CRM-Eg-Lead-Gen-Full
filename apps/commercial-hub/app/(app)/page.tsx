/**
 * Commercial Hub - foundation shell.
 *
 * The capability lives in the legacy application until its screens are
 * extracted with parity.
 */
export default function HomePage() {
  return (
    <main className="crm-foundation">
      <section className="crm-foundation-card">
        <h1 className="crm-foundation-title">Commercial Hub</h1>
        <p className="crm-foundation-text">Catalog, pricing and proposal foundation.</p>
        <p className="crm-foundation-text crm-foundation-accent" dir="ltr">
          Next.js App Router · pnpm workspace · shared packages
        </p>
      </section>
    </main>
  );
}