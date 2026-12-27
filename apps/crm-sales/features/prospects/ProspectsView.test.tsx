import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InputHTMLAttributes, ReactNode } from 'react';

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

vi.mock('@aqar/i18n', () => ({
  useI18n: () => ({ t: translate, locale: 'en' }),
}));

vi.mock('@aqar/ui/primitives', () => ({
  Button: ({ children, onClick, type }: { children?: ReactNode; onClick?: () => void; type?: 'button' | 'submit' }) => (
    <button onClick={onClick} type={type}>{children}</button>
  ),
  Card: ({ children }: { children?: ReactNode }) => <section>{children}</section>,
  CardHeader: ({ children }: { children?: ReactNode }) => <header>{children}</header>,
  CardTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
  EmptyState: ({ title }: { title?: string }) => <div>{title}</div>,
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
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
  StatusText: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));

vi.mock('@aqar/ui/controls', () => ({
  Table: ({ children }: { children?: ReactNode }) => <table>{children}</table>,
}));

vi.mock('@aqar/ui/data-workspace', () => ({
  DataPagination: () => null,
}));

vi.mock('@aqar/ui/layout', () => ({
  Stat: ({ label, onClick }: { label: string; onClick?: () => void }) => (
    <button onClick={onClick}>{label}</button>
  ),
}));

vi.mock('@aqar/ui/page-header', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

vi.mock('./CoverageCard', () => ({ CoverageCard: () => null }));

vi.mock('../social/SocialNotice', () => ({
  SocialNotice: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

vi.mock('lucide-react', () => ({
  Building2: () => null,
}));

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
    fetchProspects
      .mockImplementationOnce(() => firstPage.promise)
      .mockImplementationOnce(() => filteredPage.promise);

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
