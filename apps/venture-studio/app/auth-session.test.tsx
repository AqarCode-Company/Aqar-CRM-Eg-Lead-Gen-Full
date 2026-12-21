// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

afterEach(cleanup);

const firebase = vi.hoisted(() => ({
  onAuthStateChanged: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('firebase/auth', () => firebase);

import { AuthProvider, useAuth } from '@aqar/auth';

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <p>{auth.authReady ? auth.user?.uid ?? 'signed-out' : 'loading'}</p>
      <button type="button" onClick={() => void auth.signInWithGoogle()}>google</button>
      <button type="button" onClick={() => void auth.signOut()}>sign-out</button>
      {auth.authError && <p role="alert">{auth.authError}</p>}
    </div>
  );
}

describe('shared Firebase session provider', () => {
  beforeEach(() => {
    firebase.onAuthStateChanged.mockReset();
    firebase.signInWithEmailAndPassword.mockReset();
    firebase.signInWithPopup.mockReset().mockResolvedValue(undefined);
    firebase.signOut.mockReset().mockResolvedValue(undefined);
  });

  it('settles safely when Firebase is not configured and refuses sign-in', async () => {
    render(
      <AuthProvider auth={{} as never} googleProvider={{} as never} configured={false}>
        <Probe />
      </AuthProvider>,
    );

    expect(await screen.findByText('signed-out')).toBeTruthy();
    expect(firebase.onAuthStateChanged).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'google' }));
    expect((await screen.findByRole('alert')).textContent).toContain('authError.notConfigured');
  });

  it('subscribes to Firebase session changes and supports sign-in and sign-out', async () => {
    const user = { uid: 'verified-user' };
    let notify: ((next: typeof user | null) => void) | undefined;
    firebase.onAuthStateChanged.mockImplementation((_auth, callback) => {
      notify = callback;
      callback(null);
      return vi.fn();
    });

    render(
      <AuthProvider auth={{} as never} googleProvider={{} as never} configured>
        <Probe />
      </AuthProvider>,
    );

    expect(await screen.findByText('signed-out')).toBeTruthy();
    notify?.(user);
    expect(await screen.findByText('verified-user')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'google' }));
    await waitFor(() => expect(firebase.signInWithPopup).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'sign-out' }));
    await waitFor(() => expect(firebase.signOut).toHaveBeenCalledTimes(1));
  });
});
