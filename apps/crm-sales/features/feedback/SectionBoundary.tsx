import React from 'react';
import { useOptionalI18n } from '@aqar/i18n';
import { isChunkLoadError } from './lazyView';

/**
 * The third boundary: one section of a screen, not the screen and not the app.
 *
 * The root boundary keeps the app alive and the view boundary keeps the route alive, but a chart that
 * throws should not take a page of numbers with it. This one draws inside the section's own box, keeps
 * the rest of the page usable, and offers a retry that re-renders only what it wraps.
 *
 * It never hides the failure: the error and the component stack go to the console with the section name.
 */
interface SectionBoundaryProps {
  children: React.ReactNode;
  /** Where this section sits, for the log line: "dashboard:revenue", "company:timeline". */
  where: string;
  /** What the reader sees above the retry. Defaults to a neutral sentence. */
  title?: string;
}

interface SectionBoundaryState {
  error: Error | null;
}

export class SectionBoundary extends React.Component<SectionBoundaryProps, SectionBoundaryState> {
  state: SectionBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): SectionBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (isChunkLoadError(error)) return;
    console.error(`[section-boundary:${this.props.where}]`, error, info.componentStack);
  }

  private retry = (): void => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;
    return <SectionFailure title={this.props.title} onRetry={this.retry} />;
  }
}

/** The words live in a function component, because a class cannot read the reader's language. */
function SectionFailure({ title, onRetry }: { title?: string; onRetry: () => void }) {
  const ar = useOptionalI18n().locale === 'ar';
  return (
    <div
      role="alert"
      className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-card)] border border-[var(--error)]/40 bg-[var(--error-muted)] p-[var(--space-4)]"
    >
      <div className="text-sm font-semibold text-[var(--error-text)]">
        {title ?? (ar ? 'الحتة دي من الصفحة وقفت، وباقي الصفحة شغالة.' : 'This part of the page stopped. The rest still works.')}
      </div>
      <div className="text-xs leading-normal text-[var(--muted-foreground)]">
        {ar ? 'جرّب تاني، ولو رجعت تاني ابعتلنا وقت حصولها.' : 'Try again. If it comes back, send us the time it happened.'}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="h-8 w-fit rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-[var(--space-3)] text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        {ar ? 'جرّب تاني' : 'Try again'}
      </button>
    </div>
  );
}
