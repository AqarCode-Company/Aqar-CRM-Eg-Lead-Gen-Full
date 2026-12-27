// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

/**
 * The command palette finds records, not only screens.
 *
 * The palette was navigation-only: the rows came from the sidebar's own table, so a company name
 * typed into it matched nothing. The rows now come from the `global-search` action, which searches
 * the caller's workspace. What this file holds in place:
 *
 *   - a company name finds the company and opens its profile;
 *   - a contact name finds the contact and opens the company that owns it;
 *   - one character is not a search;
 *   - a late answer for an earlier term never replaces the current term's rows;
 *   - a second account signing in on the same browser cannot see the first account's records.
 */
const mocks = vi.hoisted(() => ({
  fetchWorkspaceReminders: vi.fn(),
  searchGlobalRecords: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
  auth: {
    current: { uid: 'ws-a', email: 'a@example.test', displayName: 'A' } as {
      uid: string;
      email: string;
      displayName: string;
    },
  },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/companies',
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ authReady: true, user: mocks.auth.current, signOut: mocks.signOut }),
}));
vi.mock('./quick-add', () => ({ useQuickAdd: () => null }));
vi.mock('../features/crm/crmService', () => ({
  fetchWorkspaceReminders: mocks.fetchWorkspaceReminders,
  searchGlobalRecords: mocks.searchGlobalRecords,
}));

const { AppShellHost } = await import('./shell');

const REMINDERS = { overdueCount: 0, dueTodayCount: 0, upcomingCount: 0, items: [] };

const COMPANY = {
  type: 'company' as const,
  id: 'co-1',
  companyId: 'co-1',
  label: 'شركة النيل للتطوير',
  secondary: 'القاهرة · 0100',
};
const CONTACT = {
  type: 'contact' as const,
  id: 'ct-1',
  companyId: 'co-9',
  label: 'أحمد محمود',
  secondary: 'شركة النيل للتطوير',
};

function renderShell() {
  return render(
    <I18nProvider initialLocale="en">
      <AppShellHost>
        <div>page</div>
      </AppShellHost>
    </I18nProvider>,
  );
}

/** Opens the palette the way a reader does: the header's search control. */
function openPalette() {
  fireEvent.click(screen.getByRole('button', { name: /Search/ }));
  return screen.getByRole('combobox');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

afterEach(cleanup);

beforeEach(() => {
  mocks.auth.current = { uid: 'ws-a', email: 'a@example.test', displayName: 'A' };
  mocks.fetchWorkspaceReminders.mockReset();
  mocks.searchGlobalRecords.mockReset();
  mocks.push.mockReset();
  mocks.fetchWorkspaceReminders.mockResolvedValue(REMINDERS);
  mocks.searchGlobalRecords.mockResolvedValue([]);
});

describe('the shell palette’s record search', () => {
  it('finds a company by name and opens its profile', async () => {
    mocks.searchGlobalRecords.mockResolvedValue([COMPANY]);
    renderShell();
    const input = openPalette();

    fireEvent.change(input, { target: { value: 'النيل' } });

    const option = await screen.findByRole('option', { name: /شركة النيل للتطوير/ });
    fireEvent.click(option);

    expect(mocks.searchGlobalRecords).toHaveBeenCalledWith('النيل', expect.anything());
    expect(mocks.push).toHaveBeenCalledWith('/companies/co-1');
  });

  it('finds a contact by name and opens the company that owns it', async () => {
    mocks.searchGlobalRecords.mockResolvedValue([CONTACT]);
    renderShell();
    const input = openPalette();

    fireEvent.change(input, { target: { value: 'أحمد' } });

    const option = await screen.findByRole('option', { name: /أحمد محمود/ });
    fireEvent.click(option);

    expect(mocks.push).toHaveBeenCalledWith('/companies/co-9');
  });

  it('keeps a row the server found on a field the row does not display', async () => {
    // The server matches a company on its address or a tag as well as its name. The palette filters
    // the rows it is handed by its own query text, so a row whose label and subtitle never contain
    // the term would be dropped in the client and the search would look empty again.
    mocks.searchGlobalRecords.mockResolvedValue([
      { type: 'company', id: 'co-2', companyId: 'co-2', label: 'مؤسسة النور', secondary: '' },
    ]);
    renderShell();
    const input = openPalette();

    fireEvent.change(input, { target: { value: 'القاهرة' } });

    expect(await screen.findByRole('option', { name: /مؤسسة النور/ })).toBeTruthy();
  });

  it('does not ask the server for a single character', async () => {
    renderShell();
    const input = openPalette();

    fireEvent.change(input, { target: { value: 'ن' } });
    await new Promise((settle) => setTimeout(settle, 400));

    expect(mocks.searchGlobalRecords).not.toHaveBeenCalled();
  });

  it('never paints a late answer for an earlier term over the current one', async () => {
    const first = deferred<unknown[]>();
    const second = deferred<unknown[]>();
    mocks.searchGlobalRecords
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    renderShell();
    const input = openPalette();

    fireEvent.change(input, { target: { value: 'النيل' } });
    await waitFor(() => expect(mocks.searchGlobalRecords).toHaveBeenCalledTimes(1));

    fireEvent.change(input, { target: { value: 'النيل للتطوير' } });
    await waitFor(() => expect(mocks.searchGlobalRecords).toHaveBeenCalledTimes(2));

    second.resolve([COMPANY]);
    expect(await screen.findByRole('option', { name: /شركة النيل للتطوير/ })).toBeTruthy();

    // The first request answers last. Its rows belong to a term the reader has moved past.
    first.resolve([{ ...COMPANY, id: 'stale', companyId: 'stale', label: 'النيل للتطوير القديم' }]);
    await new Promise((settle) => setTimeout(settle, 50));

    expect(screen.queryByRole('option', { name: /القديم/ })).toBeNull();
  });

  it('drops the previous account’s records when a second account signs in', async () => {
    mocks.searchGlobalRecords.mockResolvedValue([COMPANY]);
    const { rerender } = renderShell();
    const input = openPalette();
    fireEvent.change(input, { target: { value: 'النيل' } });
    expect(await screen.findByRole('option', { name: /شركة النيل للتطوير/ })).toBeTruthy();

    mocks.auth.current = { uid: 'ws-b', email: 'b@example.test', displayName: 'B' };
    mocks.searchGlobalRecords.mockReturnValue(new Promise(() => {}));
    rerender(
      <I18nProvider initialLocale="en">
        <AppShellHost>
          <div>page</div>
        </AppShellHost>
      </I18nProvider>,
    );

    await waitFor(() => expect(screen.queryByRole('option', { name: /شركة النيل للتطوير/ })).toBeNull());
  });
});
