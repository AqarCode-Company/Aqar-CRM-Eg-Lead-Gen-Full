import type { Metadata } from 'next';
import { MatchingGate } from './MatchingGate';

export const metadata: Metadata = {
  title: 'المطابقة · AqarCode Growth & Operations',
  description: 'مطابقة الأعمال والمواهب مع احتياجات السوق المسجلة.',
};

export default function MatchingPage() {
  return <MatchingGate />;
}
