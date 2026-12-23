import type { Metadata } from 'next';
import { PrivacyPolicy } from '@aqar/ui/legal/privacy-policy';

export const metadata: Metadata = {
  title: 'سياسة الخصوصية · AqarCode CRM',
  description: 'كيف يتعامل AqarCode CRM مع بيانات الحساب والعمل والتواصل.',
  robots: { index: true, follow: true },
};

export default function PrivacyPolicyPage() {
  return <PrivacyPolicy />;
}
