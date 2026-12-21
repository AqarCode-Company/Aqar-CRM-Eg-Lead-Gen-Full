import type { Metadata } from 'next';
import { DataDeletion } from '@aqar/ui/legal/data-deletion';

export const metadata: Metadata = {
  title: 'حذف البيانات · AqarCode CRM',
  description: 'كيف تطلب حذف بياناتك من AqarCode CRM.',
};

export default function DataDeletionPage() {
  return <DataDeletion />;
}
