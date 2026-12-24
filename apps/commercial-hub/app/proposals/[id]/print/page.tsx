import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { IssuedPrintView } from '../../../../features/proposals/IssuedPrintView';

/**
 * The printable copy of an issued proposal, outside the `(app)` group so it carries no shell.
 *
 * It is still behind the session: the view renders the sign-in screen until the auth provider has a
 * user, and the API refuses a row from another workspace. A client-facing document is not a public
 * page.
 */
export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Issued proposal · AqarCode Commercial Hub' : 'عرض سعر صادر · AqarCode Commercial Hub';
  return {
    title,
    description: locale === 'en' ? 'The proposal as it was issued.' : 'عرض السعر كما صدر.',
    robots: { index: false, follow: false },
  };
}

export default async function IssuedProposalPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <IssuedPrintView proposalId={decodeURIComponent(id)} />;
}
