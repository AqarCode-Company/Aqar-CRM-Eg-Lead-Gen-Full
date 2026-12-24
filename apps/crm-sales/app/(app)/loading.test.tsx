// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import WorkspaceLoading from './loading';

/**
 * The workspace boundary keeps the frame and swaps only the content.
 *
 * The shell already writes `<main id="crm-main">`; a fallback that adds its own would give the
 * page two main landmarks and make the skip link skip past the content. The skeleton is the
 * shared primitive, so the loading shape matches the one the gates render inside the page.
 */
afterEach(cleanup);

describe('the workspace loading boundary', () => {
  it('adds no main landmark of its own', () => {
    const { container } = render(<WorkspaceLoading />);

    expect(container.querySelector('main')).toBeNull();
  });

  it('draws the shared skeleton rows', () => {
    const { container } = render(<WorkspaceLoading />);

    expect(container.querySelectorAll('[class*="animate-pulse"]').length).toBe(6);
  });
});
