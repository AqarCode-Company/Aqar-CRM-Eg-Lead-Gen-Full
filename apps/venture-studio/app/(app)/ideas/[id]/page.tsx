import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { IdeaDetailGate } from './IdeaDetailGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Idea · AqarCode Venture Studio',
        description: 'The evaluation, the audit history and the attachments of one idea.',
      }
    : {
        title: 'فكرة · AqarCode Venture Studio',
        description: 'تقييم الفكرة وسجل تغييراتها ومرفقاتها.',
      };
}

export default async function IdeaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <IdeaDetailGate ideaId={decodeURIComponent(id)} />;
}
