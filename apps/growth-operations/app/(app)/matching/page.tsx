import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { MatchingGate } from './MatchingGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? { title: "Work matching · AqarCode Growth & Operations", description: "Match opportunities and talent against recorded market needs." }
    : { title: "المطابقة · AqarCode Growth & Operations", description: "مطابقة الأعمال والمواهب مع احتياجات السوق المسجلة." };
}

export default function MatchingPage() {
  return <MatchingGate />;
}
