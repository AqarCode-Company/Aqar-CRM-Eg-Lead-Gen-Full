import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { JobsGate } from './JobsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Jobs · AqarCode Growth & Operations',
        description: 'Monitor background processing jobs and their status.',
      }
    : {
        title: 'المهام الخلفية · AqarCode Growth & Operations',
        description: 'متابعة مهام المعالجة الخلفية وحالاتها.',
      };
}

export default function JobsPage() {
  return <JobsGate />;
}
