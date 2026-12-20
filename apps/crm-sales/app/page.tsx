/**
 * CRM & Sales - application 05.
 *
 * This is the Next.js foundation shell, not the migrated CRM: the existing CRM stays on the
 * legacy app until each route is extracted with parity. The page is a Server Component; the
 * workspace and authentication context arrive with their shared packages.
 */
export default function CrmSalesHomePage() {
  return (
    <main className="crm-foundation">
      <section className="crm-foundation-card">
        <h1 className="crm-foundation-title">AqarCode CRM</h1>
        <p className="crm-foundation-text">
          CRM &amp; Sales foundation. The current CRM runs on the legacy application until each route is
          migrated with parity.
        </p>
        <p className="crm-foundation-text crm-foundation-accent" dir="ltr">
          Next.js App Router · pnpm workspace · shared packages
        </p>
      </section>
    </main>
  );
}
