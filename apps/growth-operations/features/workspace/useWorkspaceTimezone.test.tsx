// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { TenantProvider } from '@aqar/tenant-context';
import type { Workspace } from '@aqar/tenant-context';
import { afterEach, describe, expect, it } from 'vitest';
import { FALLBACK_TIMEZONE, useWorkspaceTimezone } from './useWorkspaceTimezone';

/**
 * The screens take their timezone from the workspace, not from a literal.
 *
 * Every gate used to pass 'Africa/Cairo' directly, so a workspace set to Riyadh would have been
 * shown Cairo's dates with no way to tell. The hook reads the tenant when there is one and falls
 * back to a named constant when there is not.
 */
function Probe() {
  return <p>{useWorkspaceTimezone()}</p>;
}

const workspace = (timezone: string) =>
  ({
    id: 'w1',
    ownerId: 'u1',
    ownerEmail: 'owner@example.com',
    ownerName: 'Owner',
    locale: 'ar',
    timezone,
    pageSize: 25,
    seededVersion: 1,
    createdAt: null,
    updatedAt: null,
  }) as Workspace;

afterEach(cleanup);

describe('the workspace timezone', () => {
  it('uses the workspace setting when a workspace is present', () => {
    render(
      <TenantProvider workspace={workspace('Asia/Riyadh')}>
        <Probe />
      </TenantProvider>,
    );
    expect(screen.getByText('Asia/Riyadh')).toBeTruthy();
  });

  it('falls back to the one named constant when there is no workspace', () => {
    render(<Probe />);
    expect(screen.getByText(FALLBACK_TIMEZONE)).toBeTruthy();
  });

  it('treats a blank workspace timezone as absent', () => {
    render(
      <TenantProvider workspace={workspace('   ')}>
        <Probe />
      </TenantProvider>,
    );
    expect(screen.getByText(FALLBACK_TIMEZONE)).toBeTruthy();
  });
});
