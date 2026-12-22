import type { Metadata } from 'next';
import { ActivitiesGate } from './ActivitiesGate';

export const metadata: Metadata = {
  title: 'الأنشطة · AqarCode CRM',
  description: 'سجل الأنشطة المرتبطة بالشركات: مكالمات ورسائل واجتماعات ونتائجها.',
};

export default function ActivitiesPage() {
  return <ActivitiesGate mode="activities" />;
}
