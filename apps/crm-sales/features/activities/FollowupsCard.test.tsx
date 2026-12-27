import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchFollowups, restartFollowup, setProspectStage, scope } = vi.hoisted(() => ({
  fetchFollowups: vi.fn(),
  restartFollowup: vi.fn(),
  setProspectStage: vi.fn(),
  scope: { market: '', place: '' },
}));

vi.mock('./followupService', () => ({ fetchFollowups, restartFollowup }));
vi.mock('../prospects/prospectService', () => ({ setProspectStage }));
vi.mock('@aqar/ui/shell/scope', () => ({ useScope: () => scope }));
vi.mock('@aqar/i18n', async (original) => {
  const t = (key: string) => key;
  return { ...(await original<typeof import('@aqar/i18n')>()), useI18n: () => ({ t, locale: 'en' }) };
});

import { FollowupsCard } from './FollowupsCard';

const row = (id: string, state: string, attempts: number) => ({
  id,
  name: id,
  state,
  attempts,
  lastChannel: 'email',
  lastSaid: 'A direct booking site',
  lastOutAt: '2026-11-30T00:00:00Z',
  lastInAt: null,
  nextAt: '2026-12-07T00:00:00Z',
});

afterEach(cleanup);

describe('FollowupsCard', () => {
  const onMoved = vi.fn();
  const onSelectCompany = vi.fn();
  const show = () => render(<FollowupsCard timezone="Africa/Cairo" revision={0} onSelectCompany={onSelectCompany} onMoved={onMoved} />);

  beforeEach(() => {
    vi.clearAllMocks();
    fetchFollowups.mockResolvedValue({
      counts: { replied: 0, decide: 1, due: 1, waiting: 0 },
      attemptsPerRound: 4,
      items: [row('Used up', 'decide', 4), row('Ready', 'due', 1)],
    });
  });

  it('offers a decision only where the round is used up, and reads again after a new round', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'activities.rounds.restart Used up' }));
    await waitFor(() => expect(fetchFollowups).toHaveBeenCalledTimes(2));
    expect(restartFollowup).toHaveBeenCalledWith('Used up');
    expect(screen.queryByRole('button', { name: 'activities.rounds.restart Ready' })).toBeNull();
  });

  it('puts a client off and tells the screen', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'activities.rounds.stop Used up' }));
    await waitFor(() => expect(onMoved).toHaveBeenCalled());
    expect(setProspectStage).toHaveBeenCalledWith('Used up', 'deferred');
  });

  it('opens the client', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Ready' }));
    expect(onSelectCompany).toHaveBeenCalledWith('Ready');
  });
});
