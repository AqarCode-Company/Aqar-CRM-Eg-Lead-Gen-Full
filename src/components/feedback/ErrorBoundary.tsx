import React from 'react';
import { isChunkLoadError, reloadOnceForNewVersion } from '../../lib/lazyView';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  componentDidCatch(error: Error): void {
    // A version mismatch is not an application error: the tab is a build behind. Reload once, on its
    // own, so he never sees the screen at all when the fix is simply the new build.
    if (isChunkLoadError(error)) reloadOnceForNewVersion();
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected application error',
    };
  }

  render() {
    if (this.state.hasError) {
      let displayMessage = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error && parsed.operationType) {
          displayMessage = `${parsed.operationType.toUpperCase()} (${parsed.path ?? 'firestore'}): ${parsed.error}`;
        }
      } catch {
        // plain error string
      }

      const stale = isChunkLoadError(new Error(this.state.errorMessage));
      return (
        <div className="min-h-dvh bg-[var(--canvas)] text-[var(--foreground)] flex items-center justify-center p-6">
          <div className="crm-stack max-w-lg w-full rounded-xl border border-[var(--error)]/40 bg-[var(--surface)] p-6" data-space="relaxed">
            <h1 className="text-lg font-semibold text-[var(--error-text)]">
              {stale ? 'فيه نسخة جديدة من الموقع' : 'حصل خطأ في الصفحة'}
            </h1>
            <p className="text-sm leading-6 text-[var(--muted-foreground)] break-words">
              {stale
                ? 'الصفحة اللي عندك اتفتحت قبل آخر تحديث. اضغط الزرار وهتتحدث لوحدها.'
                : 'حاول تحدّث الصفحة. لو الخطأ رجع تاني، ابعتلنا وقت الحصول عليه.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-4 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-sm font-semibold cursor-pointer"
            >
              {stale ? 'حدّث الصفحة' : 'حاول تاني'}
            </button>
            {!stale && (
              <details className="text-xs text-[var(--muted-foreground)]">
                <summary className="cursor-pointer">تفاصيل للدعم</summary>
                <p className="mt-2 break-words font-mono-tech">{displayMessage}</p>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
