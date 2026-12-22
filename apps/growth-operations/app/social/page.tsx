import type { Metadata } from 'next';
import { SocialGate } from './SocialGate';

export const metadata: Metadata = {
  title: 'التواصل الاجتماعي · AqarCode Growth & Operations',
  description: 'إدارة الحسابات والنشر والموافقات والوارد والمردود الآلي وقوالب الرسائل.',
};

export default function SocialPage() {
  return <SocialGate />;
}
