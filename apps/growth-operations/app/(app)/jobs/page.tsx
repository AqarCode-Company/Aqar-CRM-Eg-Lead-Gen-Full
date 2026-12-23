import type { Metadata } from 'next';
import { JobsGate } from './JobsGate';

export const metadata: Metadata = {
  title: 'المهام الخلفية · AqarCode Growth & Operations',
  description: 'متابعة مهام المعالجة الخلفية وحالاتها.',
};

export default function JobsPage() {
  return <JobsGate />;
}
