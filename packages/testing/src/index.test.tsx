// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { useI18n } from '@aqar/i18n';
import { useOptionalTenant } from '@aqar/tenant-context';
import { renderWithProviders, testWorkspace } from './index';

function Probe() {
  const { dir } = useI18n();
  const tenant = useOptionalTenant();
  return <p>{`${dir}:${tenant?.id ?? 'none'}`}</p>;
}

describe('renderWithProviders', () => {
  it('provides the locale and the default workspace', () => {
    renderWithProviders(<Probe />);
    expect(screen.getByText(`rtl:${testWorkspace.id}`)).toBeTruthy();
  });

  it('honours a custom workspace', () => {
    renderWithProviders(<Probe />, { workspace: { ...testWorkspace, id: 'other-ws' } });
    expect(screen.getByText('rtl:other-ws')).toBeTruthy();
  });

  it('can render a public surface without a tenant', () => {
    renderWithProviders(<Probe />, { workspace: null });
    expect(screen.getByText('rtl:none')).toBeTruthy();
  });
});
