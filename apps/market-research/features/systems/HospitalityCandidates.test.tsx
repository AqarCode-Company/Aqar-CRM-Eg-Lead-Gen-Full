// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
import { HospitalityCandidates } from './HospitalityCandidates';

afterEach(() => { cleanup(); callApi.mockReset(); });

it('adds only the selected candidates to the chosen market', async () => {
  callApi.mockResolvedValue({ added: ['pms'], skipped: [] });
  const onAdded = vi.fn();
  render(<HospitalityCandidates market="hotels" locale="en" systems={[]} onAdded={onAdded} />);
  const submit = screen.getByRole('button', { name: 'Add to market' }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Property management system' }));
  fireEvent.click(submit);
  await waitFor(() => expect(onAdded).toHaveBeenCalledOnce());
  expect(callApi).toHaveBeenCalledWith('hospitality-systems-add', { market: 'hotels', keys: ['pms'] });
});
