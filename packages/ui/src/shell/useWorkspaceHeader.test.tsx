// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { REMINDERS_INVALIDATED_EVENT, useWorkspaceHeader } from './useWorkspaceHeader';

/**
 * The bell, the record search and quick add are the same three controls in every application. What
 * is held here is where they lead: the paths belong to CRM & Sales, whoever renders the header.
 */
const SNAPSHOT = { overdueCount: 2, dueTodayCount: 0, upcomingCount: 1, items: [] };
const t = (path: string) => path;

function setup(overrides: { ownerId?: string | null; onQuickAdd?: () => void } = {}) {
  const open = vi.fn();
  const fetchReminders = vi.fn(async () => SNAPSHOT);
  const fetchScope = vi.fn(async () => ({ markets: [], countries: [], regions: [] }));
  const search = vi.fn(async () => [
    { type: 'company' as const, id: 'co/1', companyId: null, label: 'Nile', secondary: null },
    { type: 'contact' as const, id: 'ct-1', companyId: 'co-2', label: 'Mona', secondary: null },
    { type: 'opportunity' as const, id: 'op-1', companyId: 'co-2', label: 'Site', secondary: null },
  ]);
  const view = renderHook(
    ({ ownerId }: { ownerId: string | null }) =>
      useWorkspaceHeader({ ownerId, t, search, fetchReminders, fetchScope, open, onQuickAdd: overrides.onQuickAdd }),
    { initialProps: { ownerId: overrides.ownerId === undefined ? 'ws-a' : overrides.ownerId } },
  );
  return { view, open, fetchReminders, search };
}

describe('useWorkspaceHeader', () => {
  it('opens a found record, the follow-ups and quick add on their CRM paths', async () => {
    const { view, open } = setup();
    act(() => view.result.current.palette.onQueryChange?.('nile'));
    await waitFor(() => expect(view.result.current.palette.extraItems).toHaveLength(3));
    for (const item of view.result.current.palette.extraItems ?? []) item.onSelect?.();
    view.result.current.notifications.onViewAll();
    view.result.current.quickAdd.onSelect();
    expect(open.mock.calls.map(([path]) => path)).toEqual([
      '/companies/co%2F1',
      '/companies/co-2',
      '/opportunities',
      '/activities',
      '/companies?quick-add=1',
    ]);
  });

  it('uses the host quick add when it has one', () => {
    const onQuickAdd = vi.fn();
    const { view, open } = setup({ onQuickAdd });
    view.result.current.quickAdd.onSelect();
    expect(onQuickAdd).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });

  it('asks nothing while nobody is signed in', () => {
    const { view, fetchReminders } = setup({ ownerId: null });
    expect(fetchReminders).not.toHaveBeenCalled();
    expect(view.result.current.notifications).toMatchObject({ snapshot: null, loading: false });
  });

  it('counts again when a follow-up changes, and never shows one account another account\'s counts', async () => {
    const { view, fetchReminders } = setup();
    await waitFor(() => expect(view.result.current.notifications.snapshot).toEqual(SNAPSHOT));
    act(() => void window.dispatchEvent(new Event(REMINDERS_INVALIDATED_EVENT)));
    await waitFor(() => expect(fetchReminders).toHaveBeenCalledTimes(2));
    fetchReminders.mockReturnValue(new Promise(() => {}));
    view.rerender({ ownerId: 'ws-b' });
    expect(view.result.current.notifications.snapshot).toBeNull();
  });
});
