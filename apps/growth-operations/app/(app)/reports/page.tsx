import type { Metadata } from 'next';
import { ReportsGate } from './ReportsGate';

export const metadata: Metadata = {
  title: 'التقارير · AqarCode Growth & Operations',
  description: 'سجل التعديلات وتقارير النشاط مع البحث والتصفية.',
};

export default function ReportsPage() {
  return <ReportsGate />;
}
