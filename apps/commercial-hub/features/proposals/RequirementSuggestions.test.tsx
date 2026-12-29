// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import type { WebsitePlan } from '@aqar/contracts/website-pricing';
import { RequirementSuggestions } from './RequirementSuggestions';

afterEach(cleanup);
it('explains the link and applies only after the seller chooses to replace selections', async () => {
  const apply = vi.fn();
  const load = vi.fn(async () => ({
    requirements: ['Direct booking', 'Unreviewed'],
    links: [{ requirement: 'Direct booking', systemId: 'booking' }],
    systems: [{ id: 'booking', nameAr: 'الحجز', nameEn: 'Booking', stance: 'build' as const,
      service: { kind: 'plan' as const, id: 'start', nameAr: 'بداية', nameEn: 'Starter', priceEgp: 100 } }],
  }));
  render(<I18nProvider initialLocale="en">
    <RequirementSuggestions companyId="c1" load={load}
      published={{ plans: [{ id: 'start' } as WebsitePlan], addons: [] }} onApply={apply} />
  </I18nProvider>);
  expect(await screen.findByText(/System Booking/)).toBeTruthy();
  expect(screen.getByText('No system linked yet.')).toBeTruthy();
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Replace current selections with suggestions' }));
  expect(apply).toHaveBeenCalledWith(['start'], []);
});
