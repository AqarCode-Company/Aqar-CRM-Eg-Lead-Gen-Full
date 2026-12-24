import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { WorkflowsGate } from './WorkflowsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Workflows · AqarCode Growth & Operations',
        description: 'The workflow templates and the instances running from them.',
      }
    : {
        title: 'سير العمل · AqarCode Growth & Operations',
        description: 'قوالب سير العمل والنسخ اللي شغالة منها.',
      };
}

export default function WorkflowsPage() {
  return <WorkflowsGate />;
}
