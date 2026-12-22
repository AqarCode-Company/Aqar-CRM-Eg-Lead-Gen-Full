import type { Metadata } from 'next';
import { IdeasGate } from './IdeasGate';

export const metadata: Metadata = {
  title: 'الأفكار · AqarCode Venture Studio',
  description: 'فرضيات لها دورة حياة خاصة قبل أن تصبح بحثًا أو حلولًا أو فرصًا.',
};

export default function IdeasPage() {
  return <IdeasGate />;
}
