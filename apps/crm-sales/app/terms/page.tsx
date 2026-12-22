import type { Metadata } from 'next';
import { Terms } from '@aqar/ui/legal/terms';

export const metadata: Metadata = {
  title: 'شروط الاستخدام · AqarCode CRM',
  description: 'شروط استخدام AqarCode CRM.',
};

export default function TermsPage() {
  return <Terms />;
}
