// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ShellFrame } from '@aqar/ui/shell';
import { HomeView } from './HomeView';
import type { WorkspaceSummary } from '../workspace/workspaceService';

/**
 * One main landmark per page.
 *
 * The shell already renders the page's `<main>`, so a screen rendered inside it must not render
 * another: a second main is a second landmark in the accessibility tree, and the audit's route
 * check used to ask only whether *a* main existed, so a page with two passed. This renders the
 * real shell around the real screen and counts, which is the cheapest place the rule can be
 * checked on every pull request instead of only in a browser.
 */

const workspace: WorkspaceSummary = {
  id: 'owner-1',
  ownerName: 'Owner One',
  ownerEmail: 'owner@aqar.dev',
  locale: 'en',
  timezone: 'Europe/London',
  pageSize: 100,
  provisioned: true,
  createdAt: '2026-01-05T10:00:00.000Z',
};

afterEach(cleanup);

describe('a screen inside the shell', () => {
  it('renders exactly one main landmark, the shell\u2019s own', () => {
    const { container } = render(
      <ShellFrame sidebar={<nav aria-label="sections" />} header={<span>header</span>} skipLabel="skip">
        <HomeView workspace={workspace} locale="en" />
      </ShellFrame>,
    );
    const mains = container.querySelectorAll('main');
    expect(mains).toHaveLength(1);
    expect(mains[0]?.className).toContain('crm-shell-scroll');
  });
});
