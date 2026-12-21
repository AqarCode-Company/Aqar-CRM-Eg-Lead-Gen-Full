import type { Metadata } from 'next';
import { DataDeletionConfirmed } from '@aqar/ui/legal/data-deletion-confirmed';

export const metadata: Metadata = {
  title: 'تأكيد حذف البيانات · AqarCode CRM',
  description: 'تأكيد استلام طلب حذف البيانات.',
};

export default function DataDeletionConfirmedPage() {
  return <DataDeletionConfirmed />;
}
