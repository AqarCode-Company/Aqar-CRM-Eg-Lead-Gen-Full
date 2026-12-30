import type { Metadata } from 'next';
import { CommercialDocumentPrint } from '../../../../../../features/proposals/CommercialDocumentPrint';

export const metadata: Metadata = {
  title: 'Commercial document · AqarCode Commercial Hub',
  robots: { index: false, follow: false },
};

export default async function CommercialDocumentPage({ params }: {
  params: Promise<{ id: string; documentId: string }>;
}) {
  const { id, documentId } = await params;
  return <CommercialDocumentPrint proposalId={id} documentId={documentId} />;
}
