// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionBoundary } from './SectionBoundary';
import { ViewBoundary } from './ViewBoundary';

/**
 * The three levels have to catch different things. These prove the two inner ones in isolation: a section
 * that throws leaves its neighbours on screen, and a view that throws leaves the shell outside it.
 */
function Boom(): never {
  throw new Error('deliberate failure');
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
