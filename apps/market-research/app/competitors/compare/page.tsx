import type { Metadata } from 'next';
import { CompetitorCompareGate } from './CompetitorCompareGate';

export const metadata: Metadata = {
  title: 'مقارنة المنافسين · AqarCode Market Research',
  description: 'مقارنة الخدمات والأسعار والحضور الرقمي للمنافسين.',
};

export default function CompetitorComparePage() {
  return <CompetitorCompareGate />;
}
