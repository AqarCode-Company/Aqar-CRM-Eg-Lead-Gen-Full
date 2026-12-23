import type { Metadata } from 'next';
import { ImportsGate } from './ImportsGate';

export const metadata: Metadata = {
  title: 'الاستيراد · AqarCode Growth & Operations',
  description: 'استيراد البيانات من الملفات والجداول مع المعاينة والتحقق وإدارة الدفعات.',
};

export default function ImportsPage() {
  return <ImportsGate />;
}
