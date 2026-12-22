import type { Metadata } from 'next';
import { ActivitiesGate } from '../activities/ActivitiesGate';

export const metadata: Metadata = {
  title: 'المتابعات · AqarCode CRM',
  description: 'المتابعات المستحقة والمتأخرة مع إمكانية إعادة الجدولة وإكمال المتابعة.',
};

export default function FollowUpsPage() {
  return <ActivitiesGate mode="follow-ups" />;
}
