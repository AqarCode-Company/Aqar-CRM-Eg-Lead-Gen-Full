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

  it('uses the side with more room when neither side can fit the full bubble', () => {
    const p = placeTooltip(anchorAt(18, 600), { width: 180, height: 120 }, 'top', {
      width: 1280,
      height: 160,
    });
    expect(p.placement).toBe('bottom');
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + 120).toBeLessThanOrEqual(152);
  });

  it('clamps a tooltip to both horizontal viewport gutters on narrow screens', () => {
    const narrowViewport = { width: 320, height: 640 };
    const left = placeTooltip(anchorAt(300, 0), { width: 280, height: 32 }, 'top', narrowViewport);
    const right = placeTooltip(anchorAt(300, 296), { width: 280, height: 32 }, 'top', narrowViewport);
    expect(left.left).toBe(8);
    expect(right.left).toBe(32);
  });

 
  it('clamps within a visual viewport with non-zero offsets', () => {
    const visualViewport = { width: 320, height: 240, offsetLeft: 120, offsetTop: 80 };
    const left = placeTooltip(anchorAt(140, 120), { width: 280, height: 40 }, 'top', visualViewport);
    const right = placeTooltip(anchorAt(140, 420), { width: 280, height: 40 }, 'top', visualViewport);
    expect(left.left).toBe(128);
    expect(right.left).toBe(152);
    expect(left.top).toBeGreaterThanOrEqual(88);
    expect(left.top + 40).toBeLessThanOrEqual(312);
  });

  it('uses visual viewport offsets when deciding whether to flip', () => {
    const p = placeTooltip(anchorAt(90, 180), { width: 100, height: 48 }, 'top', {
      width: 320,
      height: 240,
      offsetLeft: 100,
      offsetTop: 80,
    });
    expect(p.placement).toBe('bottom');
    expect(p.top).toBeGreaterThanOrEqual(88);
  });

  it('preserves the preferred side when it fits even if the opposite side has more room', () => {
    const p = placeTooltip(anchorAt(300, 600), { width: 120, height: 24 }, 'top', {
      width: 1280,
      height: 1200,
    });
    expect(p.placement).toBe('top');
  });

  it('keeps long tooltip content inside a short viewport geometry', () => {
    const p = placeTooltip(anchorAt(80, 150), { width: 280, height: 500 }, 'bottom', {
      width: 320,
      height: 360,
    });
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.left + 280).toBeLessThanOrEqual(312);
    expect(p.top).toBeGreaterThanOrEqual(8);
  });
});
