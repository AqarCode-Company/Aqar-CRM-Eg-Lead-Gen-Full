import { describe, expect, it } from 'vitest';
import { resolveIdentityToolkitBase } from './authEmulator';

describe('resolveIdentityToolkitBase', () => {
  it('verifies against Google when no emulator host is set', () => {
    expect(resolveIdentityToolkitBase({})).toBe('https://identitytoolkit.googleapis.com');
    expect(resolveIdentityToolkitBase({ host: '   ' })).toBe('https://identitytoolkit.googleapis.com');
  });

  it('accepts a loopback emulator in a development process', () => {
    expect(resolveIdentityToolkitBase({ host: '127.0.0.1:9099', nodeEnv: 'development' })).toBe(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com',
    );
    expect(resolveIdentityToolkitBase({ host: 'localhost:9099' })).toBe(
      'http://localhost:9099/identitytoolkit.googleapis.com',
    );
    expect(resolveIdentityToolkitBase({ host: '127.0.0.1:9099', nodeEnv: 'test' })).toBe(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com',
    );
  });

  it('refuses a production process even when the variable is set', () => {
    expect(() =>
      resolveIdentityToolkitBase({ host: '127.0.0.1:9099', nodeEnv: 'production' }),
    ).toThrow(/production process/);
  });

  it('refuses anything that is not loopback, so a stray value cannot aim a deploy at a remote host', () => {
    expect(() => resolveIdentityToolkitBase({ host: 'auth.example.com' })).toThrow(/loopback/);
    expect(() => resolveIdentityToolkitBase({ host: '10.0.0.4:9099' })).toThrow(/loopback/);
    expect(() => resolveIdentityToolkitBase({ host: 'http://127.0.0.1:9099' })).toThrow(/loopback/);
  });
});
