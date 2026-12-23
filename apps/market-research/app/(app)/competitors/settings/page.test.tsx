import { afterEach, describe, expect, it, vi } from 'vitest';

const localeCookie = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'locale' && localeCookie.value ? { value: localeCookie.value } : undefined),
  }),
}));

import { generateMetadata } from './page';

afterEach(() => {
  localeCookie.value = undefined;
});

describe('competitor settings metadata', () => {
  it('uses Arabic for a missing or unsupported locale cookie', async () => {
    expect(await generateMetadata()).toEqual({
      title: 'إعدادات المنافسين · AqarCode Market Research',
      description: 'مراجعة المنافسين ذوي الأسماء المتشابهة وقواعد اكتشافهم.',
    });

    localeCookie.value = 'fr';
    expect(await generateMetadata()).toEqual({
      title: 'إعدادات المنافسين · AqarCode Market Research',
      description: 'مراجعة المنافسين ذوي الأسماء المتشابهة وقواعد اكتشافهم.',
    });
  });

  it('uses the current English cookie and observes a later locale change', async () => {
    localeCookie.value = 'en';
    expect(await generateMetadata()).toEqual({
      title: 'Competitor settings · AqarCode Market Research',
      description: 'Review similarly named competitors and the rules that flagged them.',
    });

    localeCookie.value = 'ar';
    expect((await generateMetadata()).title).toBe('إعدادات المنافسين · AqarCode Market Research');
  });
});
