'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { QUICK_ADD_PARAM } from '@aqar/ui/shell';
import { useToast } from '@aqar/ui/toast';
import { fetchReferenceData } from '../features/crm/crmService';
import type { ReferenceDataBundle } from '../features/crm/types';
import { QuickAddDialog } from '../features/quick-add/QuickAddDialog';

/**
 * Quick add, hosted once for the whole application.
 *
 * It is a shell surface, not a page: the legacy app opens it from the header on every route, because
 * the moment a call starts the operator is wherever they were and must not have to leave it. So the
 * provider sits above the routes and hands `openQuickAdd` to anything inside the shell - the header
 * button and the dashboard's own primary action both call it.
 *
 * The reference data is loaded once, when a session exists, for the reason the legacy shell loaded
 * it the same way: the dialog needs sectors, countries, governorates and the first pipeline stage
 * the moment it opens, and a dialog that appears empty while it fetches is a dialog the operator
 * starts typing into and loses.
 */
interface QuickAddContextValue {
  openQuickAdd: () => void | Promise<void>;
  /**
   * Goes up by one for every record quick add saves. The views fetch on the client, so
   * `router.refresh()` alone never reaches them: a gate passes this into its view's `refreshTick`.
   */
  dataVersion: number;
}

const QuickAddContext = createContext<QuickAddContextValue | null>(null);

/**
 * The quick-add action, or null outside the shell that hosts it.
 *
 * Null rather than a throw because a route can be rendered on its own - the layout test renders the
 * dashboard page without the shell - and a screen that cannot open the dialog is not a broken
 * screen; it just has one action fewer.
 */
export function useQuickAdd(): QuickAddContextValue | null {
  return useContext(QuickAddContext);
}

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { locale } = useI18n();
  const { showToast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);

  useEffect(() => {
    if (!user) {
      setRefs(null);
      return;
    }
    let cancelled = false;
    void fetchReferenceData(user.uid)
      .then((next) => {
        if (!cancelled) setRefs(next);
      })
      .catch((err) => {
        if (!cancelled) showToast(formatAppError(err, locale));
      });
    return () => {
      cancelled = true;
    };
    // The locale is read only for the message text; re-fetching on a language switch would be a
    // second read of the same reference data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const openQuickAdd = useCallback(async () => {
    if (!user) return;
    let bundle = refs;
    if (!bundle) {
      // The prefetch has not landed yet or failed: fetch now and open when it does, so the click is
      // never swallowed. The dialog is what the operator asked for; it arrives a moment later.
      try {
        bundle = await fetchReferenceData(user.uid);
        setRefs(bundle);
      } catch (err) {
        showToast(formatAppError(err, locale));
        return;
      }
    }
    setOpen(true);
  }, [user, refs, showToast, locale]);

  // Another application's header has no dialog of its own: it sends the reader here with this query.
  // The query is dropped as it is answered, so a reload does not open the dialog again.
  useEffect(() => {
    if (!user) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has(QUICK_ADD_PARAM)) return;
    url.searchParams.delete(QUICK_ADD_PARAM);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    void openQuickAdd();
  }, [user, openQuickAdd]);

  const value = useMemo(() => ({ openQuickAdd, dataVersion }), [openQuickAdd, dataVersion]);

  return (
    <QuickAddContext.Provider value={value}>
      {children}
      {open && refs && (
        <QuickAddDialog
          open={open}
          refs={refs}
          onClose={() => setOpen(false)}
          onCreated={(companyId, openDetail) => {
            setDataVersion((current) => current + 1);
            if (openDetail) {
              router.push(`/companies/${encodeURIComponent(companyId)}`);
              return;
            }
            // Saved from the list's own header: stay where the operator is and re-read the route so
            // the row they just created is in it.
            router.refresh();
          }}
          onOpenExisting={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
        />
      )}
    </QuickAddContext.Provider>
  );
}
