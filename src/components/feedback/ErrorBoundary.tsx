import React from 'react';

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

      return (
        <div className="min-h-screen bg-[var(--canvas)] text-[var(--foreground)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-xl border border-[var(--error)]/40 bg-[var(--surface)] p-6 space-y-4">
            <h1 className="text-lg font-semibold text-[var(--error)]">
              Application Error
            </h1>
            <p className="text-sm text-[var(--muted-foreground)] break-words font-mono-tech">
              {displayMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-4 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-sm font-semibold cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
