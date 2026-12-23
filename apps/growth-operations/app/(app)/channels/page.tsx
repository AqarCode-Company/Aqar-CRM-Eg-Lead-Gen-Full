import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ChannelsGate } from './ChannelsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Channels · AqarCode Growth & Operations',
        description: 'Connect and synchronize communication channels and message sources.',
      }
    : {
        title: 'القنوات · AqarCode Growth & Operations',
        description: 'ربط ومزامنة قنوات التواصل ومصادر الرسائل.',
      };
}

export default function ChannelsPage() {
  return <ChannelsGate />;
}
