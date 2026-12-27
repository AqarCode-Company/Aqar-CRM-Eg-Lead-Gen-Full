import { PrivacyPolicy } from '@aqar/ui/legal/privacy-policy';
import { publicPageMetadata } from '../public-pages';

export const metadata = publicPageMetadata({
  path: '/privacy-policy',
  title: 'سياسة الخصوصية · AqarCode CRM',
  description: 'تعرّف على البيانات التي يتعامل معها AqarCode CRM، وكيفية استخدامها وتخزينها وحمايتها وحقوقك في الوصول إليها أو حذفها.',
});

export default function PrivacyPolicyPage() {
  return <PrivacyPolicy />;
}
