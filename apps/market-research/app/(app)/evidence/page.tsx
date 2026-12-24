import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { EvidenceGate } from './EvidenceGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Evidence library · AqarCode Market Research',
        description: 'Every source this workspace holds, and the record each one supports.',
      }
    : {
        title: 'مكتبة الأدلة · AqarCode Market Research',
        description: 'كل مصدر في مساحة العمل، والسجل اللي بيدعمه.',
      };
}

export default function EvidencePage() {
  return <EvidenceGate />;
}
