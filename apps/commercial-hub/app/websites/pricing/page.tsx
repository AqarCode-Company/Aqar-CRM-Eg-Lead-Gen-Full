import type { Metadata } from 'next';
import { WebsitePricingGate } from './WebsitePricingGate';

export const metadata: Metadata = { title: 'أسعار الموقع · AqarCode Commercial Hub' };

export default function Page() {
  return <WebsitePricingGate />;
}
