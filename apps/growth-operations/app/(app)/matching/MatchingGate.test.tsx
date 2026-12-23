// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A draft must not outlive the account it was written under.
 *
 * The matching shell stays mounted when one signed-in user replaces another: `user` never goes
 * null, so nothing unmounts on its own. The profile editor is a dialog over a draft that is only
 * loaded when it is closed, so an open editor used to carry account A's skills straight into the
 * save that runs as account B - and the backend replaces the whole profile for the workspace.
 *
 * The gate keys the view by the account, so an account change remounts it. The stub below holds
 * local state the way the real editor holds its draft: without the key the value survives the
 * switch, which is exactly the bug.
 */
const state = vi.hoisted(() => ({ user: { uid: 'account-a' } as { uid: string } | null }));

vi.mock('@aqar/auth', () => ({ useAuth: () => ({ authReady: true, user: state.user }) }));
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirected'); } }));
vi.mock('@aqar/ui/primitives', () => ({ LoadingState: () => <p>loading</p> }));
vi.mock('../../../features/workspace/useWorkspaceTimezone', () => ({
  useWorkspaceTimezone: () => 'Africa/Cairo',
}));
vi.mock('../../../features/matching/WorkMatchView', async () => {
  const React = await import('react');
  return {
    WorkMatchView: ({ timezone }: { timezone: string }) => {
      const [draft, setDraft] = React.useState('');
      return (
        <label>
          {timezone}
          <input aria-label="profile draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
        </label>
      );
    },
  };
});

const { MatchingGate } = await import('./MatchingGate');

afterEach(() => {
  cleanup();
  state.user = { uid: 'account-a' };
});

describe('the matching gate', () => {
  it('drops an open draft when a different account signs in', () => {
    const { rerender } = render(<MatchingGate />);
    const draft = screen.getByLabelText('profile draft');
    fireEvent.change(draft, { target: { value: 'account A skills' } });
    expect((screen.getByLabelText('profile draft') as HTMLInputElement).value).toBe('account A skills');

    state.user = { uid: 'account-b' };
    rerender(<MatchingGate />);

    expect((screen.getByLabelText('profile draft') as HTMLInputElement).value).toBe('');
  });

  it('keeps an open draft when the same account re-renders', () => {
    const { rerender } = render(<MatchingGate />);
    fireEvent.change(screen.getByLabelText('profile draft'), { target: { value: 'account A skills' } });

    rerender(<MatchingGate />);

    expect((screen.getByLabelText('profile draft') as HTMLInputElement).value).toBe('account A skills');
  });
});
