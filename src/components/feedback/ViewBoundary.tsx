import React from 'react';
import { isDataLayerRejection } from '../../lib/dataLayerRejection';
import { isChunkLoadError, reloadOnceForNewVersion } from '../../lib/lazyView';

/**
 * The one boundary every view sits inside.
 *
 * Three things can take a screen down: a component that throws while rendering, a lazily loaded view
 * whose chunk is gone because a deploy replaced it, and a promise of ours nobody caught. They are not
 * the same failure and they do not get the same answer. A chunk that is gone means the tab is a build
 * behind, so it reloads once, guarded in sessionStorage so a broken deploy cannot put a tab in a loop.
 * Everything else keeps the app alive and shows the fallback, in Arabic, in the app's own styling.
 *
 * Only our own rejections count. The data layer marks its failures (see `lib/dataLayerRejection`), and
 * a rejection without that mark leaves the route alone: a browser extension, a third-party script, a
 * permission prompt the reader dismissed and a request the app cancelled all reject here, and none of
 * them means this screen is broken.
 *
 * Errors are logged, never swallowed: the console gets the error and the component stack, which is
 * what makes a report debuggable afterwards.
 */

interface ViewBoundaryProps {
  children: React.ReactNode;
  /** Where this boundary sits, for the log line: "app", "route:social", a view name. */
  where: string;
}

interface ViewBoundaryState {
  error: Error | null;
}

export class ViewBoundary extends React.Component<ViewBoundaryProps, ViewBoundaryState> {
  state: ViewBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ViewBoundaryState {
    return { error };
  }

  componentDidMount(): void {
    window.addEventListener('unhandledrejection', this.onRejection);
  }

  componentWillUnmount(): void {
    window.removeEventListener('unhandledrejection', this.onRejection);
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // A version mismatch is not a bug in the app: reload, and say nothing to the reader.
    if (isChunkLoadError(error)) {
      reloadOnceForNewVersion();
      return;
    }
    console.error(`[view-boundary:${this.props.where}]`, error, info.componentStack);
  }

  private onRejection = (event: PromiseRejectionEvent): void => {
    const reason = event.reason;
    // A rejection is this route's problem only when it is ours: a data-layer failure nobody handled, or
    // a chunk that is gone after a deploy. Anything else is logged and left alone. Replacing a working
    // route because an extension or a third-party script rejected is worse than the failure itself.
    if (!isDataLayerRejection(reason) && !isChunkLoadError(reason)) {
      console.warn(
        `[view-boundary:${this.props.where}] ignored an unhandled rejection that is not the data layer`,
        reason,
      );
      return;
    }
    if (isChunkLoadError(reason)) {
      if (reloadOnceForNewVersion()) return;
    }
    console.error(`[view-boundary:${this.props.where}] unhandled rejection`, reason);
    // A rejection with no handler would otherwise leave a spinner running forever.
    this.setState({ error: reason instanceof Error ? reason : new Error(String(reason ?? 'unhandled rejection')) });
  };

  private retry = (): void => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;

    const stale = isChunkLoadError(this.state.error);
    return (
      <div role="alert" className="flex min-h-[var(--boundary-min-block)] items-center justify-center p-[var(--space-4)]">
        <div className="w-full max-w-lg rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-4)]">
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            {stale ? 'فيه نسخة جديدة من الموقع' : 'الشاشة دي وقفت'}
          </h2>
          <p className="mt-[var(--space-2)] text-sm leading-6 text-[var(--muted-foreground)]">
            {stale
              ? 'الصفحة اللي عندك اتفتحت قبل آخر تحديث. حدّثها وهتشتغل عادي.'
              : 'حصل خطأ ووقف الشاشة دي لوحدها، وباقي الموقع شغال. جرّب تاني، ولو رجع تاني ابعتلنا وقت حصوله.'}
          </p>
          <div className="mt-[var(--space-4)] flex flex-wrap items-center gap-[var(--space-2)]">
            <button
              type="button"
              onClick={stale ? () => window.location.reload() : this.retry}
              className="h-9 rounded-lg bg-[var(--accent)] px-[var(--space-3)] text-sm font-semibold text-[var(--accent-foreground)] hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
            >
              {stale ? 'حدّث الصفحة' : 'جرّب تاني'}
            </button>
            <a
              href="/"
              className="h-9 rounded-lg px-[var(--space-3)] text-sm leading-9 text-[var(--muted-foreground)] hover:text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
            >
              ارجع للرئيسية
            </a>
          </div>
          {!stale && (
            <details className="mt-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
              <summary className="cursor-pointer">تفاصيل للدعم</summary>
              <p className="mt-[var(--space-2)] break-words font-mono-tech">{this.state.error.message}</p>
            </details>
          )}
        </div>
      </div>
    );
  }
}
