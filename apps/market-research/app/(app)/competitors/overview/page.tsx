import type { Metadata } from 'next';
import { CompetitorsOverviewGate } from './CompetitorsOverviewGate';

export const metadata: Metadata = {
  title: 'ملخص المنافسين · AqarCode Market Research',
  description: 'إجماليات المنافسين، التوزيع حسب الحالة والنوع، والتواريخ الأخيرة في مساحة عمل AqarCode.',
};

export default function CompetitorsOverviewPage() {
  return <CompetitorsOverviewGate />;
}
