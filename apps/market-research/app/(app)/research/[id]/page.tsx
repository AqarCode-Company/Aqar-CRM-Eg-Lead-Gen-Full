import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ResearchProjectGate } from '../ResearchGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  return store.get('locale')?.value === 'en'
    ? { title: 'Research project · AqarCode Market Research', description: 'The questions, findings, tests and conclusions of one project.' }
    : { title: 'مشروع بحث · AqarCode Market Research', description: 'أسئلة المشروع ونتايجه واختباراته وخلاصته.' };
}

export default async function ResearchProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResearchProjectGate projectId={decodeURIComponent(id)} />;
}
