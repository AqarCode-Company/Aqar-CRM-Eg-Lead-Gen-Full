import type { Metadata } from 'next';
import { WebsitesGate } from './WebsitesGate';

export const metadata: Metadata = {
  title: 'الموقع · AqarCode Commercial Hub',
  description: 'باقات كيت التسليم وحاسبة عرض السعر لمشروع الموقع.',
};

export default function WebsitesPage() {
  return <WebsitesGate />;
}
