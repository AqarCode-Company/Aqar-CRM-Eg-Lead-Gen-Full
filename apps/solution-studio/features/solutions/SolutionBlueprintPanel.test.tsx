// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
import { SolutionBlueprintPanel } from './SolutionBlueprintPanel';

beforeEach(() => {
  callApi.mockReset().mockImplementation(async (action: string) => {
    if (action === 'solution-blueprint-get') return { blueprint: null, steps: [] };
    if (action === 'solution-features-page') return { features: [] };
    return {};
  });
});
afterEach(cleanup);

it('creates a draft using the selected hospitality template', async () => {
  render(<SolutionBlueprintPanel briefId="brief-1" locale="en" />);
  fireEvent.click(await screen.findByRole('combobox', { name: 'Optional hospitality template' }));
  fireEvent.click(await screen.findByRole('option', { name: 'PMS integration' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create draft from template' }));
  await waitFor(() => expect(callApi).toHaveBeenCalledWith('solution-blueprint-save', {
    briefId: 'brief-1', templateKey: 'pms', locale: 'en',
  }));
});
