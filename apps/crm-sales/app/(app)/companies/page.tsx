import type { Metadata } from 'next';
import { CompaniesGate } from './CompaniesGate';

export const metadata: Metadata = {
  title: 'الشركات · AqarCode CRM',
  description: 'دليل الشركات مع البحث والتصفية والإنشاء والتعديل والتصدير.',
};

export default function CompaniesPage() {
  return <CompaniesGate />;
}
