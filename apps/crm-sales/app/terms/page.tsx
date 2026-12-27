import { Terms } from '@aqar/ui/legal/terms';
import { publicPageMetadata } from '../public-pages';

export const metadata = publicPageMetadata({
  path: '/terms',
  title: 'شروط الاستخدام · AqarCode CRM',
  description: 'راجع شروط استخدام AqarCode CRM، ومسؤوليات الحساب والمحتوى والتكاملات مع المنصات الخارجية والقانون الواجب التطبيق.',
});

export default function TermsPage() {
  return <Terms />;
}
