import { DataDeletionConfirmed } from '@aqar/ui/legal/data-deletion-confirmed';
import { publicPageMetadata } from '../../public-pages';

export const metadata = publicPageMetadata({
  path: '/data-deletion/confirmed',
  title: 'تأكيد طلب حذف البيانات · AqarCode CRM',
  description: 'صفحة تأكيد استلام طلب حذف البيانات.',
});

export default function DataDeletionConfirmedPage() {
  return <DataDeletionConfirmed />;
}
