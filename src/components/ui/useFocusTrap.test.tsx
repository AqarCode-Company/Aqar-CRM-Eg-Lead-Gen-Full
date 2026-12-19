// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { useFocusTrap } from './useFocusTrap';

function FocusTrapHarness({ open }: { open: boolean }) {
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useFocusTrap<HTMLDivElement>(open, openerRef);

  return (
    <>
      <button ref={openerRef} type="button">Open dialog</button>
      {open ? (
        <div ref={panelRef} role="dialog" aria-modal="true" tabIndex={-1}>
          <button type="button">Inside dialog</button>
        </div>
      ) : null}
    </>
  );
}

describe('useFocusTrap', () => {
  it('reclaims focus moved outside the open dialog and restores the opener on close', () => {
    const { rerender, getByRole, unmount } = render(<FocusTrapHarness open={false} />);
    const opener = getByRole('button', { name: 'Open dialog' });
    const outside = document.createElement('button');
    outside.type = 'button';
    outside.textContent = 'Outside dialog';
    document.body.append(outside);

    act(() => opener.focus());
    rerender(<FocusTrapHarness open />);

    const inside = getByRole('button', { name: 'Inside dialog' });
    expect(document.activeElement).toBe(inside);

    act(() => outside.focus());
    expect(document.activeElement).toBe(inside);

    rerender(<FocusTrapHarness open={false} />);
    expect(document.activeElement).toBe(opener);

    outside.remove();
    unmount();
  });
});
