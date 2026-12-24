import { describe, expect, it } from 'vitest';
import { resolveSessionGate } from './sessionGate';

/**
 * The gate order, and the one thing it must never do: let a route render before the session is
 * known, or treat a configuration failure as a signed-out visitor.
 */

const user = { uid: 'owner-1', email: 'owner@aqar.dev' };

describe('the session gate', () => {
  it('says loading until the session is known, whatever else is true', () => {
    expect(resolveSessionGate({ authReady: false, user: null }).state).toBe('loading');
    expect(resolveSessionGate({ authReady: false, user }).state).toBe('loading');
    expect(resolveSessionGate({ authReady: false, user, authConfigured: false }).state).toBe(
      'loading',
    );
  });

  it('reports a missing configuration before it reports a signed-out visitor', () => {
    // An unconfigured host has no session to be signed out of: the card that says what to set is
    // the honest screen, and a sign-in form that can never succeed is not.
    expect(resolveSessionGate({ authReady: true, user: null, authConfigured: false }).state).toBe(
      'unconfigured',
    );
  });

  it('reports a signed-out visitor once the session is known', () => {
    expect(resolveSessionGate({ authReady: true, user: null }).state).toBe('signed-out');
    expect(resolveSessionGate({ authReady: true, user: null, authConfigured: true }).state).toBe(
      'signed-out',
    );
  });

  it('hands the signed-in principal back, so a route needs no second null check', () => {
    const gate = resolveSessionGate({ authReady: true, user, authConfigured: true });
    expect(gate.state).toBe('ready');
    if (gate.state !== 'ready') throw new Error('unreachable');
    expect(gate.user.uid).toBe('owner-1');
  });

  it('treats an omitted configuration flag as configured, which is what the app without one means', () => {
    expect(resolveSessionGate({ authReady: true, user }).state).toBe('ready');
  });
});
