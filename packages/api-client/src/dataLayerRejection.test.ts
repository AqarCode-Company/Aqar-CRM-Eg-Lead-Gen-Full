import { describe, expect, it } from 'vitest';
import { isDataLayerRejection, markDataLayerRejection } from './dataLayerRejection';

describe('data-layer rejection mark', () => {
  it('recognises a marked Error with a stack', () => {
    const error = markDataLayerRejection(new Error('Data API error (HTTP 500)'));
    expect(isDataLayerRejection(error)).toBe(true);
  });

  it('returns the same error, so a throw site keeps what it threw', () => {
    const error = new Error('Not signed in');
    expect(markDataLayerRejection(error)).toBe(error);
  });

  it('does not mark an Error that never went through the data layer', () => {
    expect(isDataLayerRejection(new Error('from a browser extension'))).toBe(false);
  });

  it('refuses a marked reason that is not an Error', () => {
    // A browser can reject with anything at all; the card is only worth showing for a real failure.
    expect(isDataLayerRejection(markDataLayerRejection({ code: 500 }))).toBe(false);
    expect(isDataLayerRejection(markDataLayerRejection('nope'))).toBe(false);
    expect(isDataLayerRejection(markDataLayerRejection(undefined))).toBe(false);
  });

  it('refuses a marked Error with no stack', () => {
    const error = markDataLayerRejection(new Error('no stack'));
    error.stack = '';
    expect(isDataLayerRejection(error)).toBe(false);
  });

  it('marks an error the language will not let it write to', () => {
    const frozen = markDataLayerRejection(Object.freeze(new Error('frozen')));
    expect(isDataLayerRejection(frozen)).toBe(true);
  });
});
