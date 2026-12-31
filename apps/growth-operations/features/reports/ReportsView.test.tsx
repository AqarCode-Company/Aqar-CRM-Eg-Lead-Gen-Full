// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiReferencePanel } from './ReportsView';

vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));
vi.mock('@aqar/ui/workspace', () => ({ SectionCard: ({ children }: { children: ReactNode }) => <section>{children}</section> }));
vi.mock('@aqar/ui/primitives', () => ({
  LoadingState: () => <p>Loading</p>,
  ErrorState: ({ message, onRetry }: { message: string; onRetry: () => void }) => <button onClick={onRetry}>{message}</button>,
}));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: null }) }));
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
