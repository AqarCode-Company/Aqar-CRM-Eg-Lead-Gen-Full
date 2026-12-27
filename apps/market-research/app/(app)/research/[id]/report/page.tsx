import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ResearchReportGate } from '../../ResearchGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  return store.get('locale')?.value === 'en'
    ? { title: 'Research report · AqarCode Market Research', description: 'One research project as a sheet to print.' }
    : { title: 'تقرير البحث · AqarCode Market Research', description: 'مشروع البحث في صفحة جاهزة للطباعة.' };
}

export default async function ResearchReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResearchReportGate projectId={decodeURIComponent(id)} />;
}
