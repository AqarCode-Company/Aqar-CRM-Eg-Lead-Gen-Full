import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const services = vi.hoisted(() => ({ list: vi.fn(), compare: vi.fn() }));
const user = { uid: 'ws-1' };
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user }) }));
vi.mock('./competitorService', () => ({
  listCompetitors: services.list,
  compareCompetitors: services.compare,
}));

import { CompetitorCompareView } from './CompetitorCompareView';

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('competitor comparison', () => {
  it('requires two selections and requests the selected records', async () => {
    services.list.mockResolvedValue([
      { id: 'one', displayName: 'النيل' },
      { id: 'two', displayName: 'النور' },
    ]);
    services.compare.mockResolvedValue([]);
    render(<I18nProvider><CompetitorCompareView refreshTick={0} /></I18nProvider>);
    const first = await screen.findByLabelText('النيل');
    const second = screen.getByLabelText('النور');
    const button = screen.getByRole('button', { name: 'قارن' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(first);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(second);
    fireEvent.click(button);
    await waitFor(() => expect(services.compare).toHaveBeenCalledWith('ws-1', ['one', 'two']));
  });
});
