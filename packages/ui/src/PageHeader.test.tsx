// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageHeader } from './PageHeader';
import { PageHeaderActions } from './PageHeaderActions';
import { PageHeaderBadge } from './PageHeaderBadge';

/**
 * The header contract.
 *
 * These pin the things the migration relies on: one h1 per page, every optional part
 * truly optional, the badge tones mapped onto the one badge primitive, the action row
 * wrapping instead of overflowing, and no direction-specific or hardcoded colour in any
 * class the components write. The CSS assertions read the real stylesheet, so a rule that
 * stops wrapping fails here rather than in a phone screenshot.
 */
const PRIMITIVES = readFileSync(join(process.cwd(), 'packages/ui/src/styles/primitives.css'), 'utf8');

function ruleFor(selector: string): string {
  const start = PRIMITIVES.indexOf(`${selector} {`);
  expect(start, `${selector} is not in primitives.css`).toBeGreaterThan(-1);
  return PRIMITIVES.slice(start, PRIMITIVES.indexOf('}', start));
}

afterEach(cleanup);

describe('PageHeader', () => {
  it('renders the title as the only h1 of the page', () => {
    render(<PageHeader title="Companies" subtitle="Every company in the workspace" />);
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe('Companies');
    expect(screen.getByText('Every company in the workspace').tagName).toBe('P');
  });

  it('renders no subtitle when none is given', () => {
    const { container } = render(<PageHeader title="Companies" />);
    expect(container.querySelector('.crm-page-subtitle')).toBeNull();
  });

  it('accepts the older description prop as the subtitle', () => {
    const { container } = render(<PageHeader title="Reports" description="Audit log" />);
    expect(container.querySelector('.crm-page-subtitle')?.textContent).toBe('Audit log');
  });

  it('renders an eyebrow and contextual metadata', () => {
    render(<PageHeader eyebrow="Intelligence" title="Overview" meta="1,284" />);
    expect(screen.getByText('Intelligence').tagName).toBe('P');
    expect(screen.getByText('1,284').textContent).toBe('1,284');
  });

  it('renders breadcrumbs only when given, inside a labelled nav', () => {
    const { container, rerender } = render(<PageHeader title="Record" />);
    expect(container.querySelector('nav')).toBeNull();

    rerender(
      <PageHeader
        title="Record"
        breadcrumbsLabel="You are here"
        breadcrumbs={<a href="/companies">Companies</a>}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'You are here' });
    expect(nav.textContent).toBe('Companies');
  });

  it('renders the one back affordance as a button, or as a link when it has an href', () => {
    const onBack = vi.fn();
    const { rerender } = render(<PageHeader title="Record" back={{ label: 'Companies', onClick: onBack }} />);
    const button = screen.getByRole('button', { name: 'Companies' });
    button.click();
    expect(onBack).toHaveBeenCalledTimes(1);

    rerender(<PageHeader title="Record" back={{ label: 'Websites', href: '/websites' }} />);
    expect(screen.getByRole('link', { name: 'Websites' }).getAttribute('href')).toBe('/websites');
  });

  it('renders no action row when the screen has no actions', () => {
    const { container } = render(<PageHeader title="Assistant" />);
    expect(container.querySelector('.crm-page-actions')).toBeNull();
  });

  it('wraps plain action nodes in the shared action row', () => {
    const { container } = render(
      <PageHeader title="Jobs" actions={<button type="button">Create</button>} />,
    );
    const rows = container.querySelectorAll('.crm-page-actions');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toBe('Create');
  });

  it('does not nest a second action row when a screen passes PageHeaderActions', () => {
    const { container } = render(
      <PageHeader
        title="Jobs"
        actions={<PageHeaderActions primary={<button type="button">Create</button>} />}
      />,
    );
    expect(container.querySelectorAll('.crm-page-actions')).toHaveLength(1);
  });

  it('renders trailing content after the actions', () => {
    const { container } = render(
      <PageHeader title="Websites" actions={<button type="button">New</button>} trailing={<span>kit 4</span>} />,
    );
    const header = container.querySelector('header');
    const children = Array.from(header?.children ?? []).map((child) => child.className);
    expect(children).toHaveLength(3);
    expect(children[2]).not.toContain('crm-page-actions');
  });

  it('keeps a long title wrapping instead of overflowing', () => {
    const long = 'A very long record name that has to wrap inside the header on a phone '.repeat(3);
    const { container } = render(<PageHeader title={long} subtitle={long} />);
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.className).toContain('break-words');
    expect(title.className).toContain('crm-page-title');
    expect(container.querySelector('.crm-page-header-text')?.className).toContain('crm-page-header-text');
  });
});

describe('PageHeaderBadge', () => {
  it('uses the one badge primitive for every tone', () => {
    const { container } = render(
      <>
        <PageHeaderBadge>12</PageHeaderBadge>
        <PageHeaderBadge tone="info">Info</PageHeaderBadge>
        <PageHeaderBadge tone="success">Success</PageHeaderBadge>
        <PageHeaderBadge tone="warning">Warning</PageHeaderBadge>
        <PageHeaderBadge tone="danger">Danger</PageHeaderBadge>
      </>,
    );
    const badges = Array.from(container.querySelectorAll('.crm-badge'));
    expect(badges).toHaveLength(5);
    expect(badges.map((badge) => badge.getAttribute('data-tone'))).toEqual([
      null,
      'info',
      'success',
      'warning',
      'error',
    ]);
  });

  it('keeps figures in tabular numerals and sizes an icon the same in every badge', () => {
    const { container } = render(
      <PageHeaderBadge numeric icon={<svg />}>
        1,284
      </PageHeaderBadge>,
    );
    const badge = container.querySelector('.crm-badge') as HTMLElement;
    expect(badge.className).toContain('font-mono-tech');
    expect(badge.className).toContain('tabular-nums');
    const icon = badge.firstElementChild as HTMLElement;
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.className).toContain('[&>svg]:h-[var(--space-3)]');
  });

  it('lets a long badge wrap instead of pushing the header sideways', () => {
    const { container } = render(<PageHeaderBadge wrap>a very long status label</PageHeaderBadge>);
    const badge = container.querySelector('.crm-badge') as HTMLElement;
    expect(badge.className).toContain('whitespace-normal');
    expect(badge.className).toContain('break-words');
  });
});

describe('PageHeaderActions', () => {
  it('reads controls first, then secondary, then primary, then overflow', () => {
    const { container } = render(
      <PageHeaderActions
        primary={<button type="button">Primary</button>}
        secondary={<button type="button">Secondary</button>}
        overflow={<button type="button">More</button>}
      >
        <span>Switcher</span>
      </PageHeaderActions>,
    );
    const row = container.querySelector('.crm-page-actions') as HTMLElement;
    expect(Array.from(row.children).map((child) => child.textContent)).toEqual([
      'Switcher',
      'Secondary',
      'Primary',
      'More',
    ]);
  });
});

describe('the header standard holds in both directions and both themes', () => {
  const renderAll = () =>
    render(
      <PageHeader
        back={{ label: 'Companies', href: '/companies' }}
        eyebrow="Record"
        title="Company"
        badge={<PageHeaderBadge tone="danger">Archived</PageHeaderBadge>}
        meta="1,284"
        subtitle="Everything the record holds"
        actions={<PageHeaderActions primary={<button type="button">Save</button>} />}
      />,
    );

  it('writes no direction-specific utility, so RTL and LTR are the same rules', () => {
    const { container } = renderAll();
    const classes = container.innerHTML.match(/class="([^"]*)"/g) ?? [];
    const joined = classes.join(' ');
    expect(joined).not.toMatch(/(?:^|[\s"'`])(?:ml|mr|pl|pr|left|right)-/);
    // The one arrow mirrors with the document instead of being swapped in JS.
    expect(joined).toContain('rtl:rotate-180');
  });

  it('writes no literal colour, so light and dark both come from the tokens', () => {
    const { container } = renderAll();
    const joined = (container.innerHTML.match(/class="([^"]*)"/g) ?? []).join(' ');
    expect(joined).not.toMatch(/#[0-9a-f]{3,8}/i);
    expect(joined).not.toMatch(/\b(?:rgb|hsl|oklch|oklab)\(/i);
    expect(joined).toContain('var(--');
  });

  it('wraps the action row and keeps the title block shrinkable', () => {
    expect(ruleFor('.crm-page-actions')).toContain('flex-wrap: wrap');
    expect(ruleFor('.crm-page-header')).toContain('flex-wrap: wrap');
    expect(ruleFor('.crm-page-header-text')).toContain('min-inline-size: 0');
    expect(ruleFor('.crm-page-title')).toContain('font-size: var(--text-page-title)');
  });
});
