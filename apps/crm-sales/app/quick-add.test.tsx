import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

/**
 * The shell-level quick add: one button, one dialog, and the route it opens afterwards.
 *
 * The provider is what makes the header's action and the dashboard's action the same dialog. This
 * drives it the way a screen does - a consumer calls `openQuickAdd` - and checks that the reference
 * data is loaded before the dialog appears, that "save and open" navigates to the record, and that
 * the plain save re-reads the route the operator is already on.
 */
const mocks = vi.hoisted(() => ({
  fetchReferenceData: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.test' } }),
}));
vi.mock('@aqar/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: 'en' }),
}));
vi.mock('@aqar/ui/toast', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock('../features/crm/crmService', () => ({
  fetchReferenceData: mocks.fetchReferenceData,
}));
vi.mock('../features/quick-add/QuickAddDialog', () => ({
  QuickAddDialog: ({
    open,
    refs,
    onCreated,
  }: {
    open: boolean;
    refs: { sectors: unknown[] };
    onCreated: (companyId: string, openDetail: boolean) => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="quick-add">
        <span>{`sectors:${refs.sectors.length}`}</span>
        <button type="button" onClick={() => onCreated('cmp_new', true)}>open-detail</button>
        <button type="button" onClick={() => onCreated('cmp_new', false)}>stay</button>
      </div>
    ) : null,
}));

const { QuickAddProvider, useQuickAdd } = await import('./quick-add');

function Consumer() {
  const quickAdd = useQuickAdd();
  return (
    <button type="button" onClick={() => void quickAdd?.openQuickAdd()}>
      {`quick-add v${quickAdd?.dataVersion ?? 'none'}`}
    </button>
  );
}

function renderProvider(children: ReactNode) {
  return render(<QuickAddProvider>{children}</QuickAddProvider>);
}

// No globals in this app's Vitest setup, so Testing Library's automatic cleanup never registers:
// without this every test in the file sees the buttons the previous test rendered.
afterEach(cleanup);

describe('the quick-add provider', () => {
  beforeEach(() => {
    mocks.fetchReferenceData.mockReset().mockResolvedValue({ sectors: [{ id: 'sec_1' }, { id: 'sec_2' }] });
    mocks.push.mockReset();
    mocks.refresh.mockReset();
  });

  it('loads reference data once, opens the dialog, and navigates to the record it created', async () => {
    renderProvider(<Consumer />);

    // The prefetch runs for the signed-in session, before anyone asks for the dialog.
    await waitFor(() => expect(mocks.fetchReferenceData).toHaveBeenCalledWith('ws-1'));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^quick-add v/ }));

    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByText('sectors:2')).toBeTruthy();
    // One read for the session, not one per open.
    expect(mocks.fetchReferenceData).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'open-detail' }));
    expect(mocks.push).toHaveBeenCalledWith('/companies/cmp_new');
  });

  it('tells the open screen that its data changed, once per saved record', async () => {
    renderProvider(<Consumer />);
    await waitFor(() => expect(mocks.fetchReferenceData).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'quick-add v0' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^quick-add v/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'stay' }));
    expect(screen.getByRole('button', { name: 'quick-add v1' })).toBeTruthy();
  });

  it('re-reads the current route when the operator saves without opening the record', async () => {
    renderProvider(<Consumer />);
    await waitFor(() => expect(mocks.fetchReferenceData).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /^quick-add v/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'stay' }));

    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('opens after fetching when the prefetch has not landed yet', async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    mocks.fetchReferenceData.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));

    renderProvider(<Consumer />);
    fireEvent.click(screen.getByRole('button', { name: /^quick-add v/ }));

    // The click is not swallowed: nothing opens until the data is there, then the dialog appears.
    expect(screen.queryByRole('dialog')).toBeNull();
    resolveFetch({ sectors: [{ id: 'sec_1' }] });
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });
});
