/**
 * Shared test helpers for the workspace applications.
 *
 * A screen under test almost always needs the locale and the active workspace. Rendering it
 * inside the real providers keeps the test close to production instead of stubbing the hooks.
 */
import type { ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { TenantProvider, type Workspace } from '@aqar/tenant-context';

/** A complete workspace for tests; override only what the case is about. */
export const testWorkspace: Workspace = {
  id: 'test-workspace',
  ownerId: 'test-workspace',
  ownerEmail: 'owner@example.invalid',
  ownerName: 'Test Owner',
  locale: 'ar',
  timezone: 'Africa/Cairo',
  pageSize: 50,
  seededVersion: 0,
  createdAt: null,
  updatedAt: null,
};

export interface RenderOptions {
  /** The workspace to provide, or null to render without a tenant (a public surface). */
  workspace?: Workspace | null;
}

/**
 * Render a component inside the locale provider and, unless asked otherwise, the tenant provider.
 * Tests that exercise a screen's behavior get the same context the application gives it.
 */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}): RenderResult {
  const workspace = options.workspace === null ? null : (options.workspace ?? testWorkspace);
  return render(
    workspace ? (
      <TenantProvider workspace={workspace}>
        <I18nProvider>{ui}</I18nProvider>
      </TenantProvider>
    ) : (
      <I18nProvider>{ui}</I18nProvider>
    ),
  );
}
