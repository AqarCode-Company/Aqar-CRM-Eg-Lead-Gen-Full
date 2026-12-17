import { describe, expect, it } from 'vitest';
import { placeTooltip } from './Tooltip';

const viewport = { width: 1280, height: 800 };
const anchorAt = (top: number, left: number, width = 24, height = 24) => ({
  top,
  left,
  right: left + width,
  bottom: top + height,
  width,
  height,
});

describe('tooltip placement', () => {
  it('centres above the trigger when there is room', () => {
    const p = placeTooltip(anchorAt(300, 600), { width: 120, height: 24 }, 'top', viewport);
    expect(p.placement).toBe('top');
    expect(p.left).toBe(600 + 12 - 60);
    expect(p.top).toBe(300 - 6 - 24);
  });

  it('flips below when the trigger is too close to the top edge', () => {
    const p = placeTooltip(anchorAt(10, 600), { width: 120, height: 24 }, 'top', viewport);
    expect(p.placement).toBe('bottom');
    expect(p.top).toBe(34 + 6);
  });

  it('flips above when a bottom tooltip has no room below', () => {
    const p = placeTooltip(anchorAt(760, 600), { width: 120, height: 24 }, 'bottom', viewport);
    expect(p.placement).toBe('top');
  });

  it('keeps a wide bubble inside the right edge', () => {
    const p = placeTooltip(anchorAt(300, 1260), { width: 200, height: 24 }, 'top', viewport);
    expect(p.left).toBe(viewport.width - 200 - 8);
  });

  it('keeps a wide bubble inside the left edge', () => {
    const p = placeTooltip(anchorAt(300, 4), { width: 200, height: 24 }, 'top', viewport);
    expect(p.left).toBe(8);
  });

  it('flips a side tooltip from right to left at the right edge', () => {
    const p = placeTooltip(anchorAt(300, 1240), { width: 160, height: 24 }, 'right', viewport);
    expect(p.placement).toBe('left');
    expect(p.left).toBe(1240 - 6 - 160);
  });

  it('flips a side tooltip from left to right at the left edge', () => {
    const p = placeTooltip(anchorAt(300, 4), { width: 160, height: 24 }, 'left', viewport);
    expect(p.placement).toBe('right');
    expect(p.left).toBe(28 + 6);
  });

  it('clamps vertically for a trigger at the bottom of the viewport', () => {
    const p = placeTooltip(anchorAt(790, 600), { width: 120, height: 40 }, 'top', viewport);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + 40).toBeLessThanOrEqual(viewport.height - 8);
  });

  it('keeps a bubble taller than the space available on screen', () => {
    const p = placeTooltip(anchorAt(400, 600), { width: 120, height: 780 }, 'top', viewport);
    expect(p.top).toBeGreaterThanOrEqual(8);
  });
});
