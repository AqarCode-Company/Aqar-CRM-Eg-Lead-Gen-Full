import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ProjectsGate } from './ProjectsGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Delivery projects · AqarCode Delivery & Success' : 'مشاريع التسليم · AqarCode Delivery & Success';
  const description = locale === 'en'
    ? 'The delivery projects this workspace runs, with their milestones, deliverables, SLA and health.'
    : 'مشاريع التسليم في مساحة العمل، بمراحلها ومخرجاتها والـSLA وحالتها.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function ProjectsPage() {
  return <ProjectsGate />;
}
