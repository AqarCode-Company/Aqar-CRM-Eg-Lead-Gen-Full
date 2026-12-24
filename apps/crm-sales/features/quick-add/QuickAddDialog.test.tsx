import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangeEvent, FormEvent, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import type { ReferenceDataBundle } from '../crm/types';

/**
 * The quick-add dialog's own contract: what it sends, and what it does after.
 *
 * The batch itself is tested in `../crm/quickAddCompany.test.ts`; this is the surface above it. It
 * has to hand the service the defaults the dialog shows (the first sector and the first country, so
 * a two-field save is a real save), trim what was typed, and tell its host which record to open.
 */
const mocks = vi.hoisted(() => ({
  quickAddCompany: vi.fn(),
  findPotentialDuplicates: vi.fn(),
  showToast: vi.fn(),
  // One object, not a new literal per call: `useAuth` returns the session the app holds in state,
  // so a mock that built a fresh user on every render would change the identity the dialog's
  // effects depend on and re-run them on every pass.
  user: { uid: 'ws-1', email: 'owner@example.test' },
}));

vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock('@aqar/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: 'en' }),
}));
vi.mock('@aqar/ui/toast', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));
vi.mock('../crm/crmService', () => ({
  quickAddCompany: mocks.quickAddCompany,
  findPotentialDuplicates: mocks.findPotentialDuplicates,
}));
vi.mock('../crm/companyLabels', () => ({
  websiteStatusLabel: (status: string) => status,
}));
vi.mock('@aqar/ui/form', () => ({
  Form: ({ children, onSubmit, id }: { children?: ReactNode; onSubmit?: (event: FormEvent) => void; id?: string }) => (
    <form id={id} onSubmit={onSubmit}>{children}</form>
  ),
}));
vi.mock('@aqar/ui/primitives', () => ({
  Dialog: ({ open, title, children, footer }: { open: boolean; title: string; children?: ReactNode; footer?: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        {footer}
      </div>
    ) : null,
  FormField: ({ label, children }: { label: string; children?: ReactNode }) => (
    <label data-field-label={label}>{children}</label>
  ),
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
  Textarea: (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} />,
  Select: ({ children, value, onChange }: { children?: ReactNode; value?: string; onChange?: (event: ChangeEvent<HTMLSelectElement>) => void }) => (
    <select value={value} onChange={onChange}>{children}</select>
  ),
  Button: ({ children, onClick, type }: { children?: ReactNode; onClick?: (event: FormEvent) => void; type?: 'button' | 'submit' }) => (
    <button type={type ?? 'button'} onClick={onClick}>{children}</button>
  ),
  Checkbox: () => null,
}));

const { QuickAddDialog } = await import('./QuickAddDialog');

const refs = {
  sectors: [
    { id: 'sec_hotels', nameAr: 'الفنادق', nameEn: 'Hotels' },
    { id: 'sec_broker', nameAr: 'وساطة', nameEn: 'Brokerage' },
  ],
  countries: [{ id: 'ctr_eg', nameAr: 'مصر', nameEn: 'Egypt', callingCode: '+20' }],
  regions: [],
  pipelineStages: [],
} as unknown as ReferenceDataBundle;

// This app's Vitest setup has no globals, so Testing Library cannot register its own cleanup: without
// this, the second render in this file finds the first one still in the document.
afterEach(cleanup);

describe('QuickAddDialog', () => {
  beforeEach(() => {
    mocks.quickAddCompany.mockReset().mockResolvedValue('cmp_new');
    mocks.findPotentialDuplicates.mockReset().mockResolvedValue([]);
    mocks.showToast.mockReset();
  });

  it('sends the typed name with the sector and country the dialog shows, then reports the new record', async () => {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <QuickAddDialog open refs={refs} onClose={onClose} onCreated={onCreated} />,
    );

    fireEvent.change(container.querySelector('[data-field-label="quickAdd.companyName"] input') as HTMLInputElement, {
      target: { value: '  فندق اختبار  ' },
    });
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    await waitFor(() => expect(mocks.quickAddCompany).toHaveBeenCalledTimes(1));
    expect(mocks.quickAddCompany).toHaveBeenCalledWith(
      'ws-1',
      'owner@example.test',
      expect.objectContaining({
        companyName: 'فندق اختبار',
        sectorId: 'sec_hotels',
        countryId: 'ctr_eg',
        allowDuplicate: false,
      }),
      refs,
    );
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('cmp_new', false));
    expect(onClose).toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalled();
  });

  it('shows the refusal instead of closing when the service rejects', async () => {
    mocks.quickAddCompany.mockRejectedValue(new Error('Potential duplicate company detected.'));
    const onCreated = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <QuickAddDialog open refs={refs} onClose={onClose} onCreated={onCreated} />,
    );

    fireEvent.change(container.querySelector('[data-field-label="quickAdd.companyName"] input') as HTMLInputElement, {
      target: { value: 'فندق اختبار' },
    });
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    expect(await screen.findByText('Potential duplicate company detected.')).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
