import type { Metadata } from 'next';
import { ChannelsGate } from './ChannelsGate';

export const metadata: Metadata = {
  title: 'القنوات · AqarCode Growth & Operations',
  description: 'ربط ومزامنة قنوات التواصل ومصادر الرسائل.',
};

export default function ChannelsPage() {
  return <ChannelsGate />;
}
