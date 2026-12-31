// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiReferencePanel, ReportsView } from './ReportsView';
import { listAuditLogs } from '../crm/crmService';

vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));
vi.mock('@aqar/ui/workspace', () => ({
  SectionCard: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  DataCard: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  usePagedList: (rows: unknown[]) => ({ rows, pagination: null }),
}));
vi.mock('@aqar/ui/data-workspace', () => ({ DataPagination: () => null }));
vi.mock('@aqar/ui/controls', () => ({
  Table: ({ children }: { children: ReactNode }) => <table>{children}</table>,
}));
vi.mock('@aqar/ui/formatting', () => ({ formatDateTime: () => '2026-12-31 10:00' }));
vi.mock('@aqar/shared-utils', () => ({
  formatAppError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  createAbortableRequestController: () => ({ begin: () => new AbortController().signal, abort: () => undefined }),
  createRequestSequenceGuard: () => ({ begin: () => 1, isCurrent: () => true, invalidate: () => undefined }),
}));
vi.mock('@aqar/ui/page-header', () => ({
  PageHeader: ({ title, actions }: { title: string; actions?: ReactNode }) => (
    <header><h1>{title}</h1>{actions}</header>
  ),
}));
vi.mock('@aqar/ui/page-header-actions', () => ({
  PageHeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./apiDocUrl', () => ({ openApiDocumentUrl: () => '/api/v1/openapi.json' }));
vi.mock('@aqar/ui/primitives', () => ({
  LoadingState: () => <p>Loading</p>,
  ErrorState: ({ message, onRetry }: { message: string; onRetry: () => void }) => <button onClick={onRetry}>{message}</button>,
  EmptyState: () => <p>Empty</p>,
  SegmentedControl: ({ options, onChange }: {
    options: Array<{ value: string; label: string }>;
    onChange: (value: string) => void;
  }) => (
    <div>{options.map((option) => (
      <button key={option.value} onClick={() => onChange(option.value)}>{option.label}</button>
    ))}</div>
  ),
}));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../crm/crmService', () => ({ listAuditLogs: vi.fn() }));
vi.mock('./OutgoingMessagesPanel', () => ({ OutgoingMessagesPanel: () => null }));
vi.mock('./MarketPerformancePanel', () => ({ MarketPerformancePanel: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('retries a failed API reference request and renders the returned document', async () => {
  const fetchDoc = vi.fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ openapi: '3.1.0' }) });
  vi.stubGlobal('fetch', fetchDoc);
  render(<ApiReferencePanel url="/api/v1/openapi.json" />);
  fireEvent.click(await screen.findByRole('button', { name: 'reports.specUnavailable' }));
  expect(await screen.findByText(/3\.1\.0/)).toBeTruthy();
  expect(fetchDoc).toHaveBeenCalledTimes(2);
});

it('aborts the in-flight request when the panel unmounts or its url changes', () => {
  const fetchDoc = vi.fn(() => new Promise<never>(() => undefined));
  vi.stubGlobal('fetch', fetchDoc);
  const view = render(<ApiReferencePanel url="/api/v1/openapi.json" />);
  const first = (fetchDoc.mock.calls[0] as unknown[])[1] as { signal: AbortSignal };
  expect(first.signal.aborted).toBe(false);
  view.rerender(<ApiReferencePanel url="/api/v1/openapi-v2.json" />);
  expect(first.signal.aborted).toBe(true);
  const second = (fetchDoc.mock.calls[1] as unknown[])[1] as { signal: AbortSignal };
  expect(second.signal.aborted).toBe(false);
  view.unmount();
  expect(second.signal.aborted).toBe(true);
});

it('treats a successful response whose body is not JSON as a failure', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => { throw new SyntaxError('Unexpected token < in JSON'); },
  }));
  render(<ApiReferencePanel url="/api/v1/openapi.json" />);
  expect(await screen.findByRole('button', { name: 'reports.specUnavailable' })).toBeTruthy();
});

it('still loads the API reference when the audit log request fails', async () => {
  vi.mocked(listAuditLogs).mockRejectedValue(new Error('offline'));
  const fetchDoc = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ openapi: '3.1.0' }) });
  vi.stubGlobal('fetch', fetchDoc);
  render(<ReportsView timezone="Africa/Cairo" />);
  expect(await screen.findByRole('button', { name: 'offline' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'reports.apiDocsTab' }));
  expect(await screen.findByText(/3\.1\.0/)).toBeTruthy();
  expect(fetchDoc).toHaveBeenCalledTimes(1);
});
