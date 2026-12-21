import type { Metadata } from 'next';
import { CompetitorImportGate } from './CompetitorImportGate';

export const metadata: Metadata = {
  title: 'استيراد المنافسين · AqarCode Market Research',
};

export default function Page() {
  return <CompetitorImportGate />;
}
