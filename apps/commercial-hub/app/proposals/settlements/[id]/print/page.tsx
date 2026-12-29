import type { Metadata } from 'next';
import { SettlementPrint } from '../../../../../features/proposals/SettlementPrint';

export const metadata: Metadata = { title: 'Partner settlement statement · AqarCode', robots: { index: false, follow: false } };

export default async function SettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SettlementPrint id={id} />;
}
