import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ActivitiesGate } from '../activities/ActivitiesGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Follow-ups · AqarCode CRM',
        description: 'Due and overdue follow-ups with rescheduling and completion workflows.',
      }
    : {
        title: 'المتابعات · AqarCode CRM',
        description: 'المتابعات المستحقة والمتأخرة مع إمكانية إعادة الجدولة وإكمال المتابعة.',
      };
}

export default function FollowUpsPage() {
  return <ActivitiesGate mode="follow-ups" />;
}
