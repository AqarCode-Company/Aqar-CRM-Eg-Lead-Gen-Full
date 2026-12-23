import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { IdeasGate } from './IdeasGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Ideas · AqarCode Venture Studio',
        description: 'Hypotheses with a dedicated lifecycle before becoming research, solutions or opportunities.',
      }
    : {
        title: 'الأفكار · AqarCode Venture Studio',
        description: 'فرضيات لها دورة حياة خاصة قبل أن تصبح بحثًا أو حلولًا أو فرصًا.',
      };
}

export default function IdeasPage() {
  return <IdeasGate />;
}
