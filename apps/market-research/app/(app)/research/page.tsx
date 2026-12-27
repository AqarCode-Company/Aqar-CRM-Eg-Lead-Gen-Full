import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ResearchGate } from './ResearchGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  return store.get('locale')?.value === 'en'
    ? { title: 'Research projects · AqarCode Market Research', description: 'What this workspace asks the market, and what it found.' }
    : { title: 'مشاريع البحث · AqarCode Market Research', description: 'بتسأل السوق عن إيه، ولقيت إيه.' };
}

export default function ResearchPage() {
  return <ResearchGate />;
}
