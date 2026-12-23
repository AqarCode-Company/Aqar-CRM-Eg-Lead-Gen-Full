import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompetitorImportGate } from './CompetitorImportGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Import competitors · AqarCode Market Research',
        description: 'Import competitor data from CSV and XLSX workbooks.',
      }
    : {
        title: 'استيراد المنافسين · AqarCode Market Research',
        description: 'استيراد بيانات المنافسين من ملفات CSV و XLSX.',
      };
}

export default function Page() {
  return <CompetitorImportGate />;
}
