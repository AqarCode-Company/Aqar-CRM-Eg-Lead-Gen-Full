import type { Metadata } from 'next';
import { ContactsGate } from './ContactsGate';

export const metadata: Metadata = {
  title: 'جهات الاتصال · AqarCode CRM',
  description: 'دليل جهات الاتصال المرتبطة بالشركات مع البحث والتصفية والتصدير.',
};

export default function ContactsPage() {
  return <ContactsGate />;
}
