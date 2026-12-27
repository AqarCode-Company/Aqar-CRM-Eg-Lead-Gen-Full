// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// One session object, as the provider hands out: a new user per render would re-read the proposal forever.
const session = vi.hoisted(() => ({ authReady: true, user: { uid: 'ws-1' } }));
vi.mock('@aqar/auth', () => ({ useAuth: () => session }));
vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'ar', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});
const timezone = vi.hoisted(() => ({ value: 'Africa/Cairo' as string | null }));
vi.mock('../workspace/useWorkspaceTimezone', () => ({ useWorkspaceTimezone: () => timezone.value }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => null }));

import { KIT } from '../websites/websitesData';
import type { Quote } from '../websites/pricing';
import { ProposalSheet } from '../websites/ProposalSheet';
import { snapshotFromProposal, snapshotFromQuote } from '../websites/proposalSnapshot';
import { IssuedPrintView } from './IssuedPrintView';
import type { Proposal } from './proposalService';

/**
 * The document a client holds, and the one defect this route exists to remove.
 *
 * Before it, the only sheet anyone could open re-resolved the tier from the kit and the figures from
 * the price list. The same reference printed different numbers the next day. So the test does what a
 * client would notice: it prints the issued proposal, then changes the source the old path read, then
 * prints again and requires the paper to be identical.
 */
const issuedQuote: Quote = {
  currency: 'EGP',
  lines: [
    {
      id: 'tier:t1-start',
      label: 'باقة البداية',
      nameAr: 'باقة البداية',
      nameEn: 'Start plan',
      kind: 'tier',
      amount: 9000,
      includesAr: ['نطاق محفوظ بالعربي'],
      includesEn: ['Stored English scope'],
    },
    { id: 'addon:seo', label: 'تحسين محركات البحث', nameAr: 'تحسين محركات البحث', nameEn: 'SEO', kind: 'addon', amount: 1500 },
  ],
  subtotal: 10500,
  discount: null,
  total: 10500,
  validityDays: 14,
  notes: ['الأسعار سارية ١٤ يومًا.'],
};

/** The row as the issue left it: reference, issue date, stored quote, stored tax line. */
const issuedRow: Proposal = {
  id: 'p-1',
  reference: 'CP-20261224-8F14E4',
  clientName: 'شركة النور',
  companyId: null,
  tierId: 'tier:t1-start',
  addonIds: ['addon:seo'],
  extraPages: 0,
  currency: 'EGP',
  language: 'ar',
  discountKind: 'none',
  discountValue: null,
  discountReason: null,
  discountActor: null,
  subtotal: 10500,
  discountTotal: 0,
  total: 10500,
  monthlyTotal: null,
  yearlyTotal: null,
  validityDays: 14,
  quote: issuedQuote,
  status: 'issued',
  version: 1,
  supersedesId: null,
  decisionReason: null,
  issuedAt: '2026-12-24T08:00:00.000Z',
  decidedAt: null,
  createdAt: '2026-12-24T07:00:00.000Z',
  updatedAt: '2026-12-24T08:00:00.000Z',
  vat: { ratePercent: 12, lineApplies: false, registrationNumber: null },
};

afterEach(() => {
  cleanup();
  timezone.value = 'Africa/Cairo';
});

/** What a reader sees: the whole rendered text of the sheet, whitespace collapsed. */
function printedText(container: HTMLElement): string {
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('the issued document does not move when its old sources do', () => {
  it('prints the same paper before and after the kit changes under it', () => {
    const before = render(<ProposalSheet snapshot={snapshotFromProposal(issuedRow, 'Africa/Cairo')} />);
    const first = printedText(before.container);
    expect(first).toContain('CP-20261224-8F14E4');
    expect(first).toContain('10,500');
    before.unmount();

    // The change the old path would have read: the kit's own name and bullets for this tier. A sheet
    // that resolved from the kit would print these instead of the stored ones.
    const tier = KIT.tiers.find((entry) => entry.id === 'tier:t1-start');
    expect(tier).toBeTruthy();
    const original = { name_ar: tier!.name_ar, includes_ar: tier!.includes_ar };
    tier!.name_ar = 'اسم تغيّر في الكتالوج';
    tier!.includes_ar = ['نطاق تغيّر في الكتالوج'];
    try {
      const after = render(<ProposalSheet snapshot={snapshotFromProposal(issuedRow, 'Africa/Cairo')} />);
      const second = printedText(after.container);
      after.unmount();

      // Identical, and the reason is visible: the changed words appear nowhere on the paper.
      expect(second).toBe(first);
      expect(second).not.toContain('اسم تغيّر في الكتالوج');
      expect(second).not.toContain('نطاق تغيّر في الكتالوج');

      // The same change is not invisible to the live path, which is what makes the assertion above
      // mean something: a draft built from the same quote now prints the kit's new name.
      const live = render(
        <ProposalSheet
          snapshot={snapshotFromQuote({
            // No tier line on the quote, so the live path has nothing but the kit to name the tier
            // with: that is the read this change removes from the reprint.
            quote: { ...issuedQuote, lines: [issuedQuote.lines[1]!] },
            tierId: 'tier:t1-start',
            addonIds: [],
            extraPages: 0,
            clientName: 'شركة النور',
            lang: 'ar',
            workspaceId: 'ws-1',
            timeZone: 'Africa/Cairo',
          })}
        />,
      );
      expect(printedText(live.container)).toContain('اسم تغيّر في الكتالوج');
      live.unmount();
    } finally {
      tier!.name_ar = original.name_ar;
      tier!.includes_ar = original.includes_ar;
    }
  });

  it('says the payment schedule was not stored rather than reading the kit for one', () => {
    const view = render(<ProposalSheet snapshot={snapshotFromProposal(issuedRow, 'Africa/Cairo')} />);
    // The issue stores no payment split, so a reprint has nothing to print and says so. The kit's
    // split for this tier is 50/40/10 and must not appear.
    expect(printedText(view.container)).toContain('جدول الدفع لم يُحفظ');
    expect(printedText(view.container)).not.toContain('50%');
    view.unmount();
  });
});

describe('the reprint route', () => {
  it('renders the stored reference and figures through the sheet', async () => {
    render(<IssuedPrintView proposalId="p-1" load={async () => issuedRow} />);
    await waitFor(() => expect(screen.getAllByText(/CP-20261224-8F14E4/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/10,500/).length).toBeGreaterThan(0);
  });

  it('prints the issue date in the workspace zone, and nothing before that zone is known', async () => {
    // 22:30 UTC on the 24th is the 24th in London and the 25th in Cairo.
    const lateIssue: Proposal = { ...issuedRow, language: 'en', issuedAt: '2026-12-24T22:30:00.000Z' };
    const load = async () => lateIssue;
    timezone.value = null;
    const { rerender } = render(<IssuedPrintView proposalId="p-1" load={load} />);
    await act(async () => {});
    expect(screen.queryByText(/CP-20261224-8F14E4/)).toBeNull();

    timezone.value = 'Europe/London';
    rerender(<IssuedPrintView proposalId="p-1" load={load} />);
    expect((await screen.findAllByText('24 December 2026')).length).toBeGreaterThan(0);

    timezone.value = 'Africa/Cairo';
    rerender(<IssuedPrintView proposalId="p-1" load={load} />);
    expect(screen.getAllByText('25 December 2026').length).toBeGreaterThan(0);
  });

  it('refuses to print a draft as an issued document', async () => {
    const draft: Proposal = { ...issuedRow, reference: null, issuedAt: null, status: 'draft' };
    render(<IssuedPrintView proposalId="p-2" load={async () => draft} />);
    await waitFor(() => expect(screen.getByText(/لسه ما صدرش/)).toBeTruthy());
  });
});
