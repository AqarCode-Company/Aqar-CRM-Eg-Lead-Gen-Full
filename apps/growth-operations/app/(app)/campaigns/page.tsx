import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CampaignsGate } from './CampaignsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Campaigns · AqarCode Growth & Operations',
        description: 'Outreach campaign management: targeting, messaging, approval and sending.',
      }
    : {
        title: 'الحملات · AqarCode Growth & Operations',
        description: 'إدارة حملات التواصل: الاستهداف، الرسائل، الاعتماد والإرسال.',
      };
}

export default function CampaignsPage() {
  return <CampaignsGate />;
}
