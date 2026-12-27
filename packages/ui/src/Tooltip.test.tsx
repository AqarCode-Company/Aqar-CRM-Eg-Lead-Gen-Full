// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './Tooltip';

/** A tooltip that stays after the reader has moved on is worse than none, so most of these are about closing. */
const wait = () => act(() => { vi.advanceTimersByTime(1000); });
/** The control is described by its tooltip while it is open; the bubble itself still fades out after. */
const isOpen = (name: string) => screen.getByRole('button', { name }).hasAttribute('aria-describedby');

function setup() {
  render(
    <>
      <Tooltip label="Collapse menu"><button type="button">menu</button></Tooltip>
      <Tooltip label="Reminders"><button type="button">bell</button></Tooltip>
      <p>page</p>
    </>,
  );
  return screen.getByRole('button', { name: 'menu' });
}
const focusVisible = (element: Element, value: boolean) =>
  vi.spyOn(element, 'matches').mockImplementation((selector) => (selector === ':focus-visible' ? value : Element.prototype.matches.call(element, selector)));

describe('Tooltip', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('opens on hover and on keyboard focus', () => {
    const menu = setup();
    fireEvent.pointerOver(menu, { pointerType: 'mouse' });
    wait();
    expect(isOpen('menu')).toBe(true);
    const bell = screen.getByRole('button', { name: 'bell' });
    focusVisible(bell, true);
    fireEvent.focus(bell);
    wait();
    expect(isOpen('bell')).toBe(true);
    // One at a time.
    expect(isOpen('menu')).toBe(false);
  });

  it('stays closed when focus is handed back to a control that was clicked', () => {
    const menu = setup();
    focusVisible(menu, false);
    fireEvent.pointerDown(menu, { pointerType: 'mouse' });
    fireEvent.focus(menu);
    wait();
    expect(isOpen('menu')).toBe(false);
  });

  it.each([
    ['the control is pressed', (menu: Element) => fireEvent.pointerDown(menu, { pointerType: 'mouse' })],
    ['the pointer moves elsewhere without a leave event', () => fireEvent.pointerMove(screen.getByText('page'))],
    ['the window loses focus', () => fireEvent.blur(window)],
  ])('closes when %s', (_name, leave) => {
    const menu = setup();
    fireEvent.pointerOver(menu, { pointerType: 'mouse' });
    wait();
    expect(isOpen('menu')).toBe(true);
    leave(menu);
    wait();
    expect(isOpen('menu')).toBe(false);
  });
});
