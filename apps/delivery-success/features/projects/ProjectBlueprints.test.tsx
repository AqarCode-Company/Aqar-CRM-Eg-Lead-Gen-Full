// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProjectBlueprints } from './ProjectBlueprints';

afterEach(cleanup);
it('shows ordered source steps and links back to the solution', () => {
  render(<ProjectBlueprints locale="en" blueprints={[{
    id: 'b1', briefId: 's1', summary: 'Hotel website', status: 'handed_off',
    steps: [{ id: 's1', name: 'Discovery', detail: 'Agree scope', position: 0, estimateDays: null }],
  }]} />);
  expect(screen.getByText('1. Discovery')).toBeTruthy();
  expect(screen.getByText('Agree scope')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Open solution in Studio' }).getAttribute('href')).toMatch(/\/solutions\/s1$/);
});
