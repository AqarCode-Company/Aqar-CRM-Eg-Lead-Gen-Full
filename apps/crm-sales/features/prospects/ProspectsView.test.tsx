import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const { fetchProspectOverview, fetchProspects, setProspectStage, translate } = vi.hoisted(() => ({
  fetchProspectOverview: vi.fn(),
  fetchProspects: vi.fn(),
  setProspectStage: vi.fn(),
  translate: (key: string) => key,
}));

vi.mock('./prospectService', () => ({
  fetchProspectOverview,
  fetchProspects,
  setProspectStage,
}));

vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ t: translate, locale: 'en' });
  return { useI18n, useOptionalI18n: useI18n };
});

// The screen is rendered with the real kit; only the listbox is swapped for a native select, which
// jsdom can drive.
vi.mock('@aqar/ui/primitives', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@aqar/ui/primitives')>()),
  Select: ({
    children,
    onValueChange,
    value,
    disabled,
    'aria-label': ariaLabel,
  }: {
    children?: ReactNode;
    onValueChange?: (value: string) => void;
    value?: string;
    disabled?: boolean;
    'aria-label'?: string;
  }) => (
    <select
      aria-label={ariaLabel}
      disabled={disabled}
      value={value}
      onChange={(event) => onValueChange?.(event.target.value)}
    >
      {children}
    </select>
  ),
}));

vi.mock('./CoverageCard', () => ({ CoverageCard: () => null }));

import { ProspectsView } from './ProspectsView';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function prospectPage(name: string) {
  return {
    total: 1,
    page: 1,
    pageSize: 25,
    hasMore: false,
    items: [
      {
        id: name,
        name,
        region: null,
        source: null,
        hasWebsite: false,
        websiteStatus: null,
        phone: null,
        stageCode: 'new',
        bucket: 'likely',
        lastContactAt: null,
        nextAction: null,
        nextActionDueAt: null,
      },
    ],
  };
}

// Unmount after each test: work the shell scheduled must not run once the test's window is gone.
afterEach(cleanup);

describe('ProspectsView request ordering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchProspectOverview.mockResolvedValue({
      total: 0,
      buckets: [],
      stages: {},
      governorates: [],
      sources: [],
    });
  });

  it('keeps the latest filter response when an earlier request finishes later', async () => {
    const firstPage = deferred<ReturnType<typeof prospectPage>>();
    const filteredPage = deferred<ReturnType<typeof prospectPage>>();
    fetchProspects.mockImplementationOnce(() => firstPage.promise).mockImplementationOnce(() => filteredPage.promise);

    render(<ProspectsView timezone="Africa/Cairo" onSelectCompany={() => {}} />);

    await waitFor(() => expect(fetchProspects).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('common.search'), {
      target: { value: 'newer filter' },
    });
    await waitFor(() => expect(fetchProspects).toHaveBeenCalledTimes(2));

    filteredPage.resolve(prospectPage('Newest result'));
    await screen.findAllByText('Newest result');

    firstPage.resolve(prospectPage('Stale result'));
    await waitFor(() => {
      expect(screen.queryByText('Stale result')).toBeNull();
      expect(screen.getAllByText('Newest result').length).toBeGreaterThan(0);
    });
  });
});

describe('ProspectsView state picker', () => {
  it('shows the state a stage belongs to, and does not write when that state is picked again', async () => {
    const page = prospectPage('Live deal');
    Object.assign(page.items[0]!, { stageCode: 'negotiation', bucket: 'responded' });
    fetchProspects.mockResolvedValue(page);
    setProspectStage.mockReset().mockResolvedValue({});
    render(<ProspectsView timezone="Africa/Cairo" onSelectCompany={() => {}} />);

    const [picker] = await screen.findAllByLabelText('prospects.rowStateAria Live deal');
    expect((picker as HTMLSelectElement).value).toBe('responded');

    fireEvent.change(picker!, { target: { value: 'responded' } });
    expect(setProspectStage).not.toHaveBeenCalled();

    fireEvent.change(picker!, { target: { value: 'implemented' } });
    await waitFor(() => expect(setProspectStage).toHaveBeenCalledWith('Live deal', 'won'));
  });
});
