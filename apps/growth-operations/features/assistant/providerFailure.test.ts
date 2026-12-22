import { describe, expect, it } from 'vitest';
import { providerTestFailure } from './ProviderCard';

/**
 * A provider's failure reaches him as a sentence, never as a status code. "HTTP 429" on his own key in
 * front of a client says nothing about whose fault it is or what to do next.
 */
const t = (key: string) => key;

describe('providerTestFailure', () => {
  it('names a rate limit and says to wait', () => {
    expect(providerTestFailure('HTTP 429: rate limit', t)).toBe('assistant.testFailedRate');
  });

  it('names a rejected key', () => {
    expect(providerTestFailure('HTTP 401', t)).toBe('assistant.testFailedAuth');
    expect(providerTestFailure('HTTP 403: forbidden', t)).toBe('assistant.testFailedAuth');
  });

  it('names an unreachable provider and a timeout', () => {
    expect(providerTestFailure('fetch failed', t)).toBe('assistant.testFailedNetwork');
    expect(providerTestFailure('ETIMEDOUT', t)).toBe('assistant.testFailedTimeout');
  });

  it('falls back to a sentence for anything else, and never to the raw code', () => {
    const text = providerTestFailure('weird provider error 418', t);
    expect(text).toBe('assistant.testFailedUnknown');
    expect(text).not.toContain('418');
  });
});
