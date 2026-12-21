import type { Metadata } from 'next';
import { MarketIntelligenceGate } from './MarketIntelligenceGate';

export const metadata: Metadata = {
  title: 'ذكاء السوق · AqarCode Market Research',
};

export default function Page() {
  return <MarketIntelligenceGate />;
}
