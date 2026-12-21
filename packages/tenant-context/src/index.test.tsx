// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TenantProvider, useOptionalTenant, useTenant, type Workspace } from './index';

const workspace: Workspace = {
  id: 'ws-1',
  ownerId: 'ws-1',
  ownerEmail: 'a@example.invalid',
  ownerName: 'A',
  locale: 'ar',
  timezone: 'Africa/Cairo',
  pageSize: 50,
  seededVersion: 1,
  createdAt: null,
  updatedAt: null,
};

function Reader() {
  const tenant = useTenant();
  const optional = useOptionalTenant();
  return <p>{`${tenant.id}:${optional?.id ?? 'none'}`}</p>;
}

describe('tenant context', () => {
  it('gives the workspace to a screen under the provider', () => {
    render(
      <TenantProvider workspace={workspace}>
        <Reader />
      </TenantProvider>,
    );
    expect(screen.getByText('ws-1:ws-1')).toBeTruthy();
  });

  it('refuses useTenant outside the provider', () => {
    expect(() => render(<Reader />)).toThrow('useTenant must be used within TenantProvider');
  });

  it('returns null from the optional hook outside the provider', () => {
    function Optional() {
      return <p>{useOptionalTenant()?.id ?? 'none'}</p>;
    }
    render(<Optional />);
    expect(screen.getByText('none')).toBeTruthy();
  });
});
