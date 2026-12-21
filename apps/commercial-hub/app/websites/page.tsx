import type { Metadata } from 'next';
import { WebsitesGate } from './WebsitesGate';

export const metadata: Metadata = { title: 'كيت المواقع · AqarCode Commercial Hub' };

export default function Page() {
  return <WebsitesGate />;
}
