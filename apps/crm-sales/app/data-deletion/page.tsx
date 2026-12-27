import { DataDeletion } from '@aqar/ui/legal/data-deletion';
import { publicPageMetadata } from '../public-pages';

export const metadata = publicPageMetadata({
  path: '/data-deletion',
  title: 'حذف البيانات · AqarCode CRM',
  description: 'تعرف على كيفية تقديم طلب حذف البيانات المرتبطة بحساب AqarCode CRM، والبيانات التي يشملها الطلب والمدة المتوقعة للتنفيذ.',
});

export default function DataDeletionPage() {
  return <DataDeletion />;
}
