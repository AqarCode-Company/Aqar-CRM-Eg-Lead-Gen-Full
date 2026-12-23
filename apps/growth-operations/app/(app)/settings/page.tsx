import type { Metadata } from 'next';
import { SettingsGate } from './SettingsGate';

export const metadata: Metadata = {
  title: 'الإعدادات · AqarCode Growth & Operations',
  description: 'إعدادات مساحة العمل: القطاعات والمناطق والمراحل والمصادر والوسوم ورموز الـ API.',
};

export default function SettingsPage() {
  return <SettingsGate />;
}
