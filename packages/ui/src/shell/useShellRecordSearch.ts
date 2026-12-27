'use client';
import { useEffect, useMemo, useState } from 'react';
import { Building2, GitBranch, Users } from 'lucide-react';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import type { ShellPaletteItem } from './ShellCommandPalette';

/** One record the workspace search found. The host supplies the search; this package calls no API. */
export interface ShellSearchRecord {
  type: 'company' | 'contact' | 'opportunity';
  id: string;
  companyId: string | null;
  label: string;
  secondary: string | null;
}

export type ShellSearch = (term: string, signal: AbortSignal) => Promise<ShellSearchRecord[]>;

/**
 * The shell palette's record rows: a company or a contact found by name.
 *
 * The palette's own filter only sees the rows it was handed, so the search behind it has to be the
 * server's - one request per pause in typing, against the `global-search` action, which scopes the
 * query to the caller's workspace. Three things keep that safe to type into:
 *
 *   - a floor of two characters and a 250 ms debounce, so a word is one request, not one per key;
 *   - the in-flight request is aborted when the term moves on, and a late answer for an older term
 *     is dropped rather than painted over the newer one;
 *   - the rows are held with the account that asked for them. Signing out, or a second account
 *     signing in on the same browser, cannot leave the first account's records in the palette.
 *
 * The API caps the response; this adds nothing to it.
 */
export const SHELL_SEARCH_MIN_LENGTH = 2;
export const SHELL_SEARCH_DEBOUNCE_MS = 250;

export interface ShellRecordSearch {
  extraItems: ShellPaletteItem[];
  loading: boolean;
  onQueryChange: (query: string) => void;
}

export function useShellRecordSearch({
  ownerId,
  search,
  label,
  onOpen,
}: {
  ownerId: string | null;
  search: ShellSearch;
  /** The translation function, for the group heading and each row's type. */
  label: (path: string) => string;
  /** Where a chosen row goes. The caller owns the routes. */
  onOpen: (result: ShellSearchRecord) => void;
}): ShellRecordSearch {
  const [query, setQuery] = useState('');
  const [snapshot, setSnapshot] = useState<{ owner: string; term: string; rows: ShellSearchRecord[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [abort] = useState(createAbortableRequestController);
  const [sequence] = useState(createRequestSequenceGuard);
  const owner = ownerId;

  useEffect(() => {
    const term = query.trim();
    if (!owner || term.length < SHELL_SEARCH_MIN_LENGTH) {
      abort.abort();
      sequence.invalidate();
      setSnapshot(null);
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const signal = abort.begin();
      const request = sequence.begin();
      setLoading(true);
      search(term, signal)
        .then((rows) => {
          if (sequence.isCurrent(request)) setSnapshot({ owner, term, rows });
        })
        .catch(() => {
          // A failed search is an empty list, not an error state: the palette still shows the
          // navigation rows the reader can use.
          if (sequence.isCurrent(request) && !signal.aborted) setSnapshot({ owner, term, rows: [] });
        })
        .finally(() => {
          if (sequence.isCurrent(request)) setLoading(false);
        });
    }, SHELL_SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
      sequence.invalidate();
    };
  }, [owner, query, search]);

  // Read through the owner, so a result fetched for the previous account is not rendered for even
  // one frame while the effect above is still clearing it.
  const visible = snapshot && snapshot.owner === owner ? snapshot : null;
  const rows = visible?.rows ?? [];
  const term = visible?.term ?? '';

  const extraItems = useMemo(
    () =>
      rows.map((result) => ({
        id: `search-${result.type}-${result.id}`,
        label: result.label,
        // The palette filters the rows it is handed by its own query text. These rows were selected
        // by the server, on fields the row does not display - a tag, an address, a phone - so the
        // term travels with them: a record the server found must not vanish in the client's second
        // filter, which is how a working search comes to look empty.
        searchText: [result.secondary ?? '', term].join(' '),
        group: label('app.searchResults'),
        hint: label(`app.searchType.${result.type}`),
        icon: result.type === 'company' ? Building2 : result.type === 'contact' ? Users : GitBranch,
        onSelect: () => onOpen(result),
      })),
    [rows, term, label, onOpen],
  );

  return { extraItems, loading, onQueryChange: setQuery };
}
