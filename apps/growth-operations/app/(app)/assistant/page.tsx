import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AssistantGate } from './AssistantGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Assistant · AqarCode Growth & Operations',
        description: 'AI assistant: conversations, providers and models, skills and proposals.',
      }
    : {
        title: 'المساعد · AqarCode Growth & Operations',
        description: 'المساعد الذكي: المحادثات، المزودون والنماذج، المهارات والمقترحات.',
      };
}

export default function AssistantPage() {
  return <AssistantGate />;
}
