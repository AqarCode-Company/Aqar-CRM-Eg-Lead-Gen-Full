'use client';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * The route host's record that this module's data changed.
 *
 * The legacy shell kept one counter in `App` and bumped it after an import or a mutation, and every
 * view that shows that data carried it as `refreshTick` in its read effect's dependencies. The
 * Next.js shell splits those screens into routes, so the counter belongs to the segment they share:
 * it survives navigation between them, and a screen that writes tells the host, which re-reads
 * whatever is mounted.
 */
export interface DataRefreshSignal {
  /** Advances after every completed write. A view reads it as a dependency of its read effect. */
  refreshTick: number;
  /** Called once a write has landed, so mounted views re-read what they show. */
  notifyDataChanged: () => void;
}

/** A view rendered outside the host has nothing to tell: it keeps its own tick and a no-op. */
const NO_HOST: DataRefreshSignal = { refreshTick: 0, notifyDataChanged: () => {} };

const DataRefreshContext = createContext<DataRefreshSignal | null>(null);

export function DataRefreshProvider({ children }: { children: ReactNode }) {
  const [refreshTick, setRefreshTick] = useState(0);
  const notifyDataChanged = useCallback(() => setRefreshTick((tick) => tick + 1), []);
  const value = useMemo<DataRefreshSignal>(
    () => ({ refreshTick, notifyDataChanged }),
    [refreshTick, notifyDataChanged],
  );
  return <DataRefreshContext.Provider value={value}>{children}</DataRefreshContext.Provider>;
}

export function useDataRefresh(): DataRefreshSignal {
  return useContext(DataRefreshContext) ?? NO_HOST;
}
