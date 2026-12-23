import type { Metadata } from 'next';
import { AssistantGate } from './AssistantGate';

export const metadata: Metadata = {
  title: 'المساعد · AqarCode Growth & Operations',
  description: 'المساعد الذكي: المحادثات، المزودون والنماذج، المهارات والمقترحات.',
};

export default function AssistantPage() {
  return <AssistantGate />;
}
