import type { Metadata } from 'next';
import { CompetitorDetailGate } from './CompetitorDetailGate';

export const metadata: Metadata = {
  title: 'تفاصيل المنافس · AqarCode Market Research',
  description: 'خدمات المنافس وحضوره السوقي والرقمي ومصادره وملاحظاته في مساحة عمل AqarCode.',
};

export default async function CompetitorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CompetitorDetailGate competitorId={decodeURIComponent(id)} />;
}
