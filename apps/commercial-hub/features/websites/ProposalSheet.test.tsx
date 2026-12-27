// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProposalSheet, formatProposalDate } from './ProposalSheet';
import { snapshotFromQuote } from './proposalSnapshot';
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
      snapshot={snapshotFromQuote({
        quote,
        tierId: 'tier:t1-start',
        addonIds: [],
        extraPages: 0,
        clientName: 'Acme',
        lang,
        workspaceId: 'ws-1',
        timeZone: 'Africa/Cairo',
      })}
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

describe('proposal reference', () => {
  it('prints no reference for an unissued draft, and says it is a draft', () => {
    renderSheet('en');
    // No number row at all: a draft has no reference, so nothing that looks like one may appear.
    expect(screen.queryByText(/^Q-\d{8}-/)).toBeNull();
    expect(screen.getByText('Draft — not issued')).toBeTruthy();
  });

  it('says the same thing in Arabic', () => {
    renderSheet('ar');
    expect(screen.queryByText(/^Q-\d{8}-/)).toBeNull();
    expect(screen.getByText('مسودة — لم يصدر بعد')).toBeTruthy();
  });
});

describe('proposal spacing', () => {
  it('pads a rendered price row with a token class Tailwind can emit', () => {
    const { container } = renderSheet('en', { ...publishedQuote, notes: ['A note'] });

    const rows = container.querySelectorAll('.crm-fact-row');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      // Every spacing utility on a row reads the scale.
      for (const token of (row.getAttribute('class') ?? '').split(/\s+/)) {
        if (!/^(?:p|px|py|pt|pb|ps|pe)-/.test(token)) continue;
        expect(token).toMatch(/^(?:p|px|py|pt|pb|ps|pe)-\[(?:var\(--space-[1-8]\)|[1-8])\]$/);
      }
    }
    // The price row carries the token padding, not the bracket-suffixed class that emits nothing.
    expect(rows[0]?.className).toContain('py-[var(--space-1)]');
    expect(rows[0]?.className).not.toMatch(/\]\./);
  });

  it('spaces the notes list with the scale rather than a half step', () => {
    const { container } = renderSheet('en', { ...publishedQuote, notes: ['First', 'Second'] });

    const list = Array.from(container.querySelectorAll<HTMLUListElement>('ul.list-disc'))
      .find((candidate) => candidate.textContent?.includes('First'));
    expect(list?.className).toContain('space-y-[var(--space-1)]');
    expect(list?.className).not.toMatch(/space-y-0\.5/);
    // No class anywhere in the document ends up with a suffix outside its brackets.
    for (const element of Array.from(container.querySelectorAll('[class]'))) {
      expect(element.getAttribute('class')).not.toMatch(/\]\.[0-9]/);
    }
  });
});

describe('proposal money', () => {
  it('prints the fractional amounts the quote holds instead of rounding them away', () => {
    // buildQuote rounds to two decimals, so a 0.5 discount on 12,900 is a total of 12,899.5. The sheet
    // used to print 12,900 and a discount of 1: a total the customer would not be charged.
    const fractional: Quote = {
      ...publishedQuote,
      subtotal: 12900,
      discount: { amount: 0.5, kind: 'amount', value: 0.5, reason: 'Rounding', actor: 'Owner' },
      total: 12899.5,
    };
    const { container } = renderSheet('en', fractional);
    expect(container.textContent).toContain('12,899.5');
    expect(container.textContent).toContain('0.5');
  });

  it('prints a whole total without a fraction', () => {
    const { container } = renderSheet('en', publishedQuote);
    expect(container.textContent).toContain('9,000');
    expect(container.textContent).not.toContain('9,000.00');
  });
});

describe('proposal dates', () => {
  it('formats the proposal civil date using an explicit UTC timezone', () => {
    const OriginalDateTimeFormat = Intl.DateTimeFormat;
    const observedOptions: Intl.DateTimeFormatOptions[] = [];
    vi.stubGlobal('Intl', {
      DateTimeFormat: class extends OriginalDateTimeFormat {
        constructor(locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
          observedOptions.push(options ?? {});
          super(locales, options);
        }
      },
    });
    try {
      expect(formatProposalDate('2026-12-22', 'en')).toBe('22 December 2026');
      expect(formatProposalDate('2026-01-01', 'en')).toBe('1 January 2026');
      expect(observedOptions.every((options) => options.timeZone === 'UTC')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

});

describe('the tax line an issued proposal carries', () => {
  it('prints the rate stored at issue, not the one the price list carries today', () => {
    // The kit says 14% today. This proposal was issued when the rate was 12%, and a reprint must
    // show the number the client was given rather than the number the kit carries now.
    render(
      <ProposalSheet
        snapshot={snapshotFromQuote({
          quote: publishedQuote,
          tierId: 'tier:t1-start',
          addonIds: [],
          extraPages: 0,
          clientName: 'Acme',
          lang: 'en',
          workspaceId: 'ws-1',
        timeZone: 'Africa/Cairo',
          vat: { ratePercent: 12, lineApplies: false, registrationNumber: null },
        })}
      />,
    );
    expect(screen.getByText(/\(12%\)/)).toBeTruthy();
    expect(screen.queryByText(/\(14%\)/)).toBeNull();
  });

  it('prints the registration number stored at issue when a VAT line applied', () => {
    render(
      <ProposalSheet
        snapshot={snapshotFromQuote({
          quote: publishedQuote,
          tierId: 'tier:t1-start',
          addonIds: [],
          extraPages: 0,
          clientName: 'Acme',
          lang: 'en',
          workspaceId: 'ws-1',
        timeZone: 'Africa/Cairo',
          vat: { ratePercent: 14, lineApplies: true, registrationNumber: 'EG-123-456' },
        })}
      />,
    );
    expect(screen.getByText(/EG-123-456/)).toBeTruthy();
  });

  it('falls back to the price list for a draft that has never been issued', () => {
    renderSheet('en');
    expect(screen.getByText(/\(14%\)/)).toBeTruthy();
  });
});
