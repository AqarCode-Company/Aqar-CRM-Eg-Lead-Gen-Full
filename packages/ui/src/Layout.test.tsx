// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Grid, type GridColumns } from './Layout';

afterEach(cleanup);

describe('shared grid layout', () => {
  const css = readFileSync('packages/ui/src/styles/primitives.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: match[1],
    declarations: match[2],
  }));

  it.each<GridColumns>([1, 2, 3, 4, 5, 6])('styles the supported %i-column grid', (columns) => {
    const { container } = render(
      <Grid columns={columns} density="compact" divider="top"><span>Item</span></Grid>,
    );
    const grid = container.firstElementChild;
    const selector = `.crm-grid-${columns}`;
    expect(grid?.classList.contains(selector.slice(1))).toBe(true);
    expect(grid?.getAttribute('data-density')).toBe('compact');
    expect(grid?.getAttribute('data-divider')).toBe('top');
    expect(rules.some((rule) => rule.selectors.split(',').some((part) => part.trim() === selector)
      && rule.declarations.includes('display: grid')
      && rule.declarations.includes('grid-template-columns:'))).toBe(true);
    for (const suffix of ["[data-density='compact']", "[data-divider='top']", "[data-divider='bottom']"]) {
      expect(rules.some((rule) => rule.selectors.includes(`${selector}${suffix}`))).toBe(true);
    }
  });
});
