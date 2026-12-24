// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { WorkflowTemplate } from '../../../features/workflow/workflowService';

/**
 * The template catalogue.
 *
 * It is the read side of the workflow engine and it moved here when `/solutions` became the
 * workspace: the assertions are that the catalogue still lists what the API returned, and that a
 * signed-out visitor is sent to the login route before anything is read.
 */

const auth = vi.hoisted(() => ({
  value: {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' } as
      | { uid: string; email: string | null; displayName: string | null }
      | null,
  },
}));

const service = vi.hoisted(() => ({ fetchWorkflowTemplates: vi.fn() }));

const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('next/navigation', () => ({ redirect: nav.redirect }));
vi.mock('../../../features/workflow/workflowService', () => ({
  fetchWorkflowTemplates: (...args: unknown[]) => service.fetchWorkflowTemplates(...args),
}));

const { TemplatesGate } = await import('./TemplatesGate');

const template: WorkflowTemplate = {
  id: 'template-1',
  templateKey: 'delivery.handover',
  name: 'Delivery handover',
  description: 'Hand a finished project over with every stage recorded.',
  createdAt: '2026-12-20T09:00:00.000Z',
  versions: [
    {
      id: 'version-1',
      versionNo: 1,
      status: 'published',
      createdAt: '2026-12-20T09:00:00.000Z',
      publishedAt: '2026-12-21T09:00:00.000Z',
    },
  ],
};

const renderRoute = () =>
  render(
    <I18nProvider initialLocale="en">
      <TemplatesGate />
    </I18nProvider>,
  );

beforeEach(() => {
  auth.value.user = { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' };
  service.fetchWorkflowTemplates.mockReset();
  nav.redirect.mockClear();
});

afterEach(() => cleanup());

describe('the templates route', () => {
  it('sends a signed-out visitor to the login route and reads nothing', () => {
    auth.value.user = null;
    service.fetchWorkflowTemplates.mockResolvedValue([]);
    expect(() => renderRoute()).toThrow('redirect:/login');
    expect(service.fetchWorkflowTemplates).not.toHaveBeenCalled();
  });

  it('lists the templates the API returned, with their versions', async () => {
    service.fetchWorkflowTemplates.mockResolvedValue([template]);
    renderRoute();
    expect(await screen.findByText('Delivery handover')).toBeTruthy();
    expect(screen.getByText('delivery.handover')).toBeTruthy();
    expect(screen.getByText(/v1 published/)).toBeTruthy();
    expect(screen.getByText('1 template · 1 published')).toBeTruthy();
  });

  it('says the catalogue is empty rather than rendering nothing', async () => {
    service.fetchWorkflowTemplates.mockResolvedValue([]);
    renderRoute();
    expect(await screen.findByText(/no solution templates yet/i)).toBeTruthy();
  });
});
