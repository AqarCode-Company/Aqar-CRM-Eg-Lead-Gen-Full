// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { markDataLayerRejection } from '../../lib/dataLayerRejection';
import { SectionBoundary } from './SectionBoundary';
import { ViewBoundary } from './ViewBoundary';

/**
 * The three levels have to catch different things. These prove the two inner ones in isolation: a section
 * that throws leaves its neighbours on screen, and a view that throws leaves the shell outside it.
 */
function Boom(): never {
  throw new Error('deliberate failure');
}

/** What the browser delivers when a promise rejects with nobody listening. */
function fireRejection(reason: unknown): void {
  const event = new Event('unhandledrejection') as Event & { reason?: unknown };
  event.reason = reason;
  window.dispatchEvent(event);
}

describe('the boundary levels', () => {
  afterEach(() => cleanup());

  it('a section that throws leaves the rest of the page rendered', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <div>
        <p>before</p>
        <SectionBoundary where="test:section">
          <Boom />
        </SectionBoundary>
        <p>after</p>
      </div>,
    );
    expect(screen.getByText('before')).toBeTruthy();
    expect(screen.getByText('after')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('وقفت');
    spy.mockRestore();
  });

  it('a view that throws leaves the shell around it rendered', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <div>
        <nav>shell navigation</nav>
        <main>
          <ViewBoundary where="test:view">
            <Boom />
          </ViewBoundary>
        </main>
      </div>,
    );
    expect(screen.getByText('shell navigation')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('وقفت');
    spy.mockRestore();
  });
});

/**
 * A rejection is only this route's problem when it is ours. These are the two directions that matter:
 * someone else's rejection leaves the route exactly as it was, and our own failed data load still says
 * so instead of leaving a spinner running.
 */
describe('the view boundary and unhandled rejections', () => {
  afterEach(() => cleanup());

  function renderRoute() {
    render(
      <div>
        <nav>shell navigation</nav>
        <main>
          <ViewBoundary where="test:route">
            <p>companies table</p>
          </ViewBoundary>
        </main>
      </div>,
    );
  }

  it('leaves the route alone when something that is not the data layer rejects', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderRoute();

    act(() => {
      fireRejection(new Error('a browser extension said no'));
    });

    expect(screen.getByText('companies table')).toBeTruthy();
    expect(screen.getByText('shell navigation')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    errorSpy.mockRestore();
  });

  it('leaves the route alone when the rejection reason is not an Error at all', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderRoute();

    act(() => {
      fireRejection('a permission prompt was dismissed');
    });
    act(() => {
      fireRejection(undefined);
    });
    act(() => {
      fireRejection(markDataLayerRejection({ code: 500 }));
    });

    expect(screen.getByText('companies table')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    warn.mockRestore();
    errorSpy.mockRestore();
  });

  it('leaves the route alone when the app cancelled the request', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cancelled = new Error('The operation was aborted.');
    cancelled.name = 'AbortError';
    renderRoute();

    act(() => {
      fireRejection(cancelled);
    });

    expect(screen.getByText('companies table')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    warn.mockRestore();
    errorSpy.mockRestore();
  });

  it('shows the error card when a data-layer failure was never handled', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderRoute();

    act(() => {
      fireRejection(markDataLayerRejection(new Error('Data API error (HTTP 500)')));
    });

    expect(screen.queryByText('companies table')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('وقفت');
    // The shell outside the boundary is untouched: this is the route failing, not the app.
    expect(screen.getByText('shell navigation')).toBeTruthy();
    errorSpy.mockRestore();
  });
});
