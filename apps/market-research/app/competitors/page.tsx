import type { Metadata } from 'next';
import { CompetitorsGate } from './CompetitorsGate';

export const metadata: Metadata = {
  title: 'المنافسون · AqarCode Market Research',
  description: 'دليل المنافسين وذكاء السوق داخل مساحة عمل AqarCode.',
};

export default function CompetitorsPage() {
  return <CompetitorsGate />;
}
