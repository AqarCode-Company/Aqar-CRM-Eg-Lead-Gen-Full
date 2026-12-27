import { describe, expect, it } from 'vitest';
import ar from '../packages/i18n/src/ar.json';
import en from '../packages/i18n/src/en.json';

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const found = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') found.set(path, value);
    else for (const [inner, text] of flatten(value, path)) found.set(inner, text);
  }
  return found;
}

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('Arabic and English messages', () => {
  const arabic = flatten(ar as Messages);
  const english = flatten(en as Messages);

  it('hold the same keys', () => {
    expect([...arabic.keys()].filter((key) => !english.has(key))).toEqual([]);
    expect([...english.keys()].filter((key) => !arabic.has(key))).toEqual([]);
  });

  it('leave no message empty and use the same placeholders', () => {
    const wrong = [...arabic].filter(([key, text]) => {
      const other = english.get(key) ?? '';
      return !text.trim() || !other.trim() || placeholders(text).join() !== placeholders(other).join();
    });
    expect(wrong.map(([key]) => key)).toEqual([]);
  });
});
