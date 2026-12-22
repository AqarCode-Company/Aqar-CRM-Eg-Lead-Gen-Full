// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProposalSheet, formatProposalDate } from './ProposalSheet';
import type { Quote } from './pricing';

/**
 * A quote whose tier line is the published one: the scope the owner sells, in both languages. The kit's
 * own tier for `tier:t1-start` carries different Arabic bullets and no English ones at all, which is what
 * makes the two sources distinguishable in the assertions below.
 */
const publishedQuote: Quote = {
  currency: 'EGP',
  lines: [
    {
      id: 'tier:t1-start',
      label: 'باقة البداية',
      nameAr: 'باقة البداية',
      nameEn: 'Start plan',
      kind: 'tier',
      amount: 9000,
      includesAr: ['نطاق منشور بالعربي'],
      includesEn: ['Published English scope'],
    },
  ],
  subtotal: 9000,
  discount: null,
  total: 9000,
  validityDays: 14,
  notes: [],
};

function renderSheet(lang: 'ar' | 'en', quote: Quote = publishedQuote) {
  return render(
    <ProposalSheet
      quote={quote}
      tierId="tier:t1-start"
      addonIds={[]}
      extraPages={0}
      clientName="Acme"
      lang={lang}
      workspaceId="ws-1"
    />,
  );
}

afterEach(cleanup);

describe('proposal scope', () => {
  it('prints the published tier scope in English instead of no scope at all', () => {
    renderSheet('en');
    expect(screen.getByText('Published English scope')).toBeTruthy();
  });

  it('prints the published Arabic scope, not the kit tier bullets it replaced', () => {
    renderSheet('ar');
    expect(screen.getByText('نطاق منشور بالعربي')).toBeTruthy();
  });
});

describe('proposal dates', () => {
  it('prints the civil date in every browser timezone', () => {
    const original = process.env.TZ;
    try {
      // A browser far enough west that local noon is already the next day in Cairo.
      for (const zone of ['Pacific/Honolulu', 'Pacific/Kiritimati', 'UTC', 'Africa/Cairo']) {
        process.env.TZ = zone;
        expect(formatProposalDate('2026-12-22', 'en')).toBe('22 December 2026');
        expect(formatProposalDate('2026-01-01', 'en')).toBe('1 January 2026');
      }
    } finally {
      process.env.TZ = original;
    }
  });

});
