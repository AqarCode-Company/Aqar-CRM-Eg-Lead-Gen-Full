import { describe, expect, it } from 'vitest';
import { resolveAuthEmulatorUrl } from '@aqar/auth';

describe('resolveAuthEmulatorUrl', () => {
  it('uses Google when the variable is absent', () => {
    expect(resolveAuthEmulatorUrl(undefined, 'development')).toBeNull();
    expect(resolveAuthEmulatorUrl('  ', 'production')).toBeNull();
  });

  it('connects to a loopback emulator in development', () => {
    expect(resolveAuthEmulatorUrl('127.0.0.1:9099', 'development')).toBe('http://127.0.0.1:9099');
    expect(resolveAuthEmulatorUrl('localhost:9099', 'development')).toBe('http://localhost:9099');
  });

  it('refuses a production build even when the variable is set', () => {
    expect(() => resolveAuthEmulatorUrl('127.0.0.1:9099', 'production')).toThrow(/production build/);
  });

  it('refuses anything that is not loopback', () => {
    expect(() => resolveAuthEmulatorUrl('auth.example.com', 'development')).toThrow(/loopback/);
    expect(() => resolveAuthEmulatorUrl('https://127.0.0.1:9099', 'development')).toThrow(/loopback/);
  });
});
