// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { setScope, syncScope, useScope } from './scope';
import { placeParts, treePaths, type ScopeOptions } from './ScopeFields';

const go = (url: string) => window.history.pushState(null, '', url);

describe('the market and place kept across pages', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    go('/');
    syncScope(`fresh-${Math.random()}`);
  });

  it('takes the choice from a link', () => {
    const { result } = renderHook(() => useScope());
    go('/companies?market=hotels&place=eg:north');
    act(() => syncScope('u1'));
    expect(result.current).toEqual({ market: 'hotels', place: 'eg:north' });
  });

  it('writes the last choice into a page that names none, and keeps the rest of its address', () => {
    act(() => syncScope('u1'));
    act(() => setScope({ market: 'hotels', place: '' }));
    go('/companies?quick-add=1#top');
    act(() => syncScope('u1'));
    expect(window.location.search).toBe('?quick-add=1&market=hotels');
    expect(window.location.hash).toBe('#top');
  });

  it('stays cleared once it is cleared', () => {
    act(() => syncScope('u1'));
    act(() => setScope({ market: 'hotels', place: 'eg' }));
    act(() => setScope({ market: '', place: '' }));
    go('/contacts');
    act(() => syncScope('u1'));
    expect(window.location.search).toBe('');
  });

  it('does not hand one account the choice of another', () => {
    act(() => syncScope('u1'));
    act(() => setScope({ market: 'hotels', place: '' }));
    go('/');
    act(() => syncScope('u2'));
    expect(window.location.search).toBe('');
    act(() => syncScope('u1'));
    expect(window.location.search).toBe('?market=hotels');
  });
});

describe('the picker reads a place back into its levels', () => {
  const node = (id: string, parentId: string | null) => ({ id, parentId, nameAr: id, nameEn: id });
  const options: ScopeOptions = {
    markets: [node('stays', 'proptech'), node('hotels', 'stays'), node('proptech', null), node('travel', null)],
    countries: [node('eg', null)],
    regions: [
      { ...node('alex', null), countryId: 'eg', direction: 'north' },
      { ...node('montaza', 'alex'), countryId: 'eg', direction: null },
    ],
  };

  it('for a country, a direction and a city', () => {
    expect(placeParts('eg', options)).toEqual({ country: 'eg', direction: '', regions: [] });
    expect(placeParts('eg:north', options)).toEqual({ country: 'eg', direction: 'north', regions: [] });
    expect(placeParts('montaza', options)).toEqual({ country: 'eg', direction: 'north', regions: ['alex', 'montaza'] });
  });

  it('and names each market by the path to it', () => {
    expect(treePaths(options.markets, (entry) => entry.nameEn).map((entry) => entry.label)).toEqual([
      'proptech',
      'proptech › stays',
      'proptech › stays › hotels',
      'travel',
    ]);
  });
});
