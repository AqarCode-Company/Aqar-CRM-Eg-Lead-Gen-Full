// @vitest-environment jsdom
import { useRef } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useFocusTrap } from './useFocusTrap';

/**
 * The keyboard contract of a modal surface: focus lands inside it, Tab and Shift+Tab wrap instead
 * of walking into the page behind, focus moved outside is reclaimed, and closing hands focus back to
 * the element that opened it.
 */

afterEach(cleanup);

function Dialog({ open, opener }: { open: boolean; opener?: React.MutableRefObject<HTMLElement | null> }) {
  const panelRef = useFocusTrap<HTMLDivElement>(open, opener);
  if (!open) return null;
  return (
    <div ref={panelRef} tabIndex={-1} data-testid="panel">
      <button type="button">first</button>
      <button type="button">last</button>
    </div>
  );
}

function Harness({ open }: { open: boolean }) {
  const openerRef = useRef<HTMLElement | null>(null);
  return (
    <div>
      <button type="button" ref={openerRef as never} data-testid="opener">
        open
      </button>
      <Dialog open={open} opener={openerRef} />
      <button type="button" data-testid="outside">
        outside
      </button>
    </div>
  );
}

describe('useFocusTrap', () => {
  it('moves focus to the first field when it opens', async () => {
    const { rerender } = render(<Harness open={false} />);
    rerender(<Harness open />);

    await waitFor(() => expect(document.activeElement?.textContent).toBe('first'));
  });

  it('wraps Tab from the last field to the first, and Shift+Tab back', async () => {
    render(<Harness open />);
    const panel = screen.getByTestId('panel');
    const buttons = panel.querySelectorAll('button');
    const first = buttons[0];
    const last = buttons[1];
    if (!first || !last) throw new Error('the panel rendered no buttons');

    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('reclaims focus that moved outside the panel', async () => {
    render(<Harness open />);
    const panel = screen.getByTestId('panel');
    const outside = screen.getByTestId('outside');

    outside.focus();
    await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
  });

  it('gives focus back to the opener when it closes', async () => {
    const { rerender } = render(<Harness open={false} />);
    const opener = screen.getByTestId('opener');
    // The opener has focus when the dialog opens, which is the case the restore exists for.
    opener.focus();
    rerender(<Harness open />);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('first'));

    rerender(<Harness open={false} />);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
