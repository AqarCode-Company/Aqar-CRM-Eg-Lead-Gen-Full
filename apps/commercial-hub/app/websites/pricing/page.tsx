import type { Metadata } from 'next';
import { WebsitesPricingGate } from './WebsitesPricingGate';

export const metadata: Metadata = {
  title: 'أسعار الموقع · AqarCode Commercial Hub',
  description: 'إدارة الباقات والإضافات المنشورة في قائمة أسعار الموقع.',
};

export default function WebsitesPricingPage() {
  return <WebsitesPricingGate />;
}
