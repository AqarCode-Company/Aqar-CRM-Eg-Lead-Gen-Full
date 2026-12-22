import type { Metadata } from 'next';
import { OpportunitiesGate } from './OpportunitiesGate';

export const metadata: Metadata = {
  title: 'الفرص · AqarCode CRM',
  description: 'لوحة الفرص البيعية بمراحلها وقيمها مع عرض جدولي ومسار تغيير المرحلة.',
};

export default function OpportunitiesPage() {
  return <OpportunitiesGate />;
}
