import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { SettingsGate } from './SettingsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Settings · AqarCode Growth & Operations',
        description: 'Workspace settings: sectors, regions, stages, sources, tags and API tokens.',
      }
    : {
        title: 'الإعدادات · AqarCode Growth & Operations',
        description: 'إعدادات مساحة العمل: القطاعات والمناطق والمراحل والمصادر والوسوم ورموز الـ API.',
      };
}

export default function SettingsPage() {
  return <SettingsGate />;
}
