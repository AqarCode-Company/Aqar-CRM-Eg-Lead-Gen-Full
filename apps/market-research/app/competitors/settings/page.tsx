import type { Metadata } from 'next';
import { CompetitorSettingsViewGate } from './CompetitorSettingsViewGate';

export const metadata: Metadata = {
  title: 'إعدادات المنافسين · AqarCode Market Research',
};

export default function Page() {
  return <CompetitorSettingsViewGate />;
}
