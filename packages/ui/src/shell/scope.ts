'use client';
import { useSyncExternalStore } from 'react';

/**
 * The market and the place the reader is working on, picked once and kept while they move between
 * the applications.
 *
 * The URL is the truth, so a link opens on the same market and place for whoever follows it. A plain
 * navigation link does not carry them, so the last choice is remembered per account and written back
 * into the URL of the page it lands on. `market` is any row of the market tree. `place` is a country
 * or a region, or one direction of a country as `<country id>:<direction>`; `api/_lib/scope.ts` reads
 * both.
 */
export interface Scope {
  market: string;
  place: string;
}

const EMPTY: Scope = { market: '', place: '' };
const storageKey = (ownerId: string) => `aqar.scope.${ownerId}`;

let current: Scope = EMPTY;
let owner: string | null = null;
const listeners = new Set<() => void>();

const isEmpty = (scope: Scope) => !scope.market && !scope.place;
const same = (a: Scope, b: Scope) => a.market === b.market && a.place === b.place;

function fromUrl(): Scope {
  const params = new URLSearchParams(window.location.search);
  return { market: params.get('market') ?? '', place: params.get('place') ?? '' };
}

function toUrl(scope: Scope): void {
  if (same(fromUrl(), scope)) return;
  const url = new URL(window.location.href);
  for (const key of ['market', 'place'] as const) {
    if (scope[key]) url.searchParams.set(key, scope[key]);
    else url.searchParams.delete(key);
  }
  window.history.replaceState(window.history.state, '', url);
}

function remembered(ownerId: string): Scope {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(ownerId)) ?? 'null');
    if (!parsed || typeof parsed !== 'object') return EMPTY;
    const { market, place } = parsed as Partial<Record<keyof Scope, unknown>>;
    return { market: typeof market === 'string' ? market : '', place: typeof place === 'string' ? place : '' };
  } catch {
    return EMPTY;
  }
}

function publish(scope: Scope): void {
  if (owner) {
    try {
      if (isEmpty(scope)) localStorage.removeItem(storageKey(owner));
      else localStorage.setItem(storageKey(owner), JSON.stringify(scope));
    } catch {
      /* a blocked storage API must not break the shell */
    }
  }
  if (same(current, scope)) return;
  current = scope;
  for (const listener of listeners) listener();
}

/** Choose a market and a place, or pass empty strings to read everything again. */
export function setScope(scope: Scope): void {
  toUrl(scope);
  publish(scope);
}

/** Bring the page and the choice together: a URL that names one wins, any other page takes the last one. */
export function syncScope(ownerId: string): void {
  const last = owner === ownerId ? current : remembered(ownerId);
  owner = ownerId;
  const url = fromUrl();
  if (isEmpty(url)) {
    toUrl(last);
    publish(last);
  } else {
    publish(url);
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The market and the place in force. Empty strings mean everything. */
export function useScope(): Scope {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY,
  );
}
