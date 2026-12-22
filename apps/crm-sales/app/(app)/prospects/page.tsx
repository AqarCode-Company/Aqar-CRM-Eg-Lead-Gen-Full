import type { Metadata } from 'next';
import { ProspectsGate } from './ProspectsGate';

export const metadata: Metadata = {
  title: 'الفرص المحتملة · AqarCode CRM',
  description: 'دليل الشركات المحتملة مع مراحل المسار وإمكانية تعديل المرحلة.',
};

export default function ProspectsPage() {
  return <ProspectsGate />;
}
