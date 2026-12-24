// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

afterEach(cleanup);

const firebase = vi.hoisted(() => ({
  onAuthStateChanged: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(),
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
    firebase.signInWithRedirect.mockReset().mockResolvedValue(undefined);
    firebase.getRedirectResult.mockReset().mockResolvedValue(null);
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

  it('reads a redirect sign-in result when the page loads', async () => {
    firebase.onAuthStateChanged.mockImplementation((_auth, callback) => {
      callback(null);
      return vi.fn();
    });

    render(
      <AuthProvider auth={{} as never} googleProvider={{} as never} configured>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => expect(firebase.getRedirectResult).toHaveBeenCalledTimes(1));
  });

  it('falls back to the redirect road when the browser refuses the popup', async () => {
    firebase.onAuthStateChanged.mockImplementation((_auth, callback) => {
      callback(null);
      return vi.fn();
    });
    firebase.signInWithPopup.mockRejectedValue(Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' }));

    render(
      <AuthProvider auth={{} as never} googleProvider={{} as never} configured>
        <Probe />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'google' }));

    await waitFor(() => expect(firebase.signInWithRedirect).toHaveBeenCalledTimes(1));
    // The refusal is the browser's, not the person's, so the card stays quiet and the trip continues.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not send someone through a redirect when they closed the popup themselves', async () => {
    firebase.onAuthStateChanged.mockImplementation((_auth, callback) => {
      callback(null);
      return vi.fn();
    });
    firebase.signInWithPopup.mockRejectedValue(
      Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' }),
    );

    render(
      <AuthProvider auth={{} as never} googleProvider={{} as never} configured>
        <Probe />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'google' }));

    expect((await screen.findByRole('alert')).textContent).toContain('authError.generic');
    expect(firebase.signInWithRedirect).not.toHaveBeenCalled();
  });
});
