// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import RouteLoading from './loading';

/**
 * The route-level boundary paints no landmark of its own.
 *
 * The shell writes `<main id="crm-main">`, the skip link targets it, and the accessibility audit
 * fails a route with more than one `<main>`. This boundary can be on screen at the same moment as
 * the shell, so a `<main>` here puts two landmarks in the document: invalid HTML, and the reason
 * the Next runtime journey's `locator('main')` hit a strict-mode violation.
 */
afterEach(cleanup);

describe('the route loading boundary', () => {
  it('adds no main landmark of its own', () => {
    const { container } = render(<RouteLoading />);

    expect(container.querySelector('main')).toBeNull();
  });

});
