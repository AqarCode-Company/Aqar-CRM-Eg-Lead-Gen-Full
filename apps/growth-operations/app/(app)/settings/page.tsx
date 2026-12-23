import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import en from '@aqar/i18n/en.json';
import ar from '@aqar/i18n/ar.json';
import { SettingsGate } from './SettingsGate';

/**
 * The title and description follow the language the layout already read from the cookie. The copy
 * lives in the dictionaries, not here: the app ships one set of strings and the metadata is one
 * more surface that has to use them.
 */
export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  const dict = locale === 'en' ? en : ar;
  const section = dict.settings;
  return {
    title: `${section.title} · AqarCode Growth & Operations`,
    description: section.subtitle,
  };
}

export default function SettingsPage() {
  return <SettingsGate />;
}
