import type { Metadata } from 'next';
import { CampaignsGate } from './CampaignsGate';

export const metadata: Metadata = {
  title: 'الحملات · AqarCode Growth & Operations',
  description: 'إدارة حملات التواصل: الاستهداف، الرسائل، الاعتماد والإرسال.',
};

export default function CampaignsPage() {
  return <CampaignsGate />;
}
