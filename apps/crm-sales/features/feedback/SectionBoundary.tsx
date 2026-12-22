import React from 'react';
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
    return (
      <div
        role="alert"
        className="flex flex-col gap-[var(--space-2)] rounded-[var(--radius-card)] border border-[var(--error)]/40 bg-[var(--error-muted)] p-[var(--space-4)]"
      >
        <div className="text-sm font-semibold text-[var(--error-text)]">
          {this.props.title ?? 'الحتة دي من الصفحة وقفت، وباقي الصفحة شغالة.'}
        </div>
        <div className="text-xs leading-5 text-[var(--muted-foreground)]">
          جرّب تاني، ولو رجعت تاني ابعتلنا وقت حصولها.
        </div>
        <button
          type="button"
          onClick={this.retry}
          className="h-8 w-fit rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-[var(--space-3)] text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          جرّب تاني
        </button>
      </div>
    );
  }
}
