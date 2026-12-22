import type { Metadata } from 'next';
import { CompanyDetailGate } from './CompanyDetailGate';

export const metadata: Metadata = {
  title: 'ملف الشركة · AqarCode CRM',
  description: 'بيانات الشركة وجهات الاتصال والفرص والأنشطة والمرفقات في شاشة واحدة.',
};

export default function CompanyDetailPage() {
  return <CompanyDetailGate />;
}
