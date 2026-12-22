import type { Metadata } from 'next';
import { CompetitorInsightsViewGate } from './CompetitorInsightsViewGate';

export const metadata: Metadata = {
  title: 'رؤى المنافسين · AqarCode Market Research',
};

export default function Page() {
  return <CompetitorInsightsViewGate />;
}
