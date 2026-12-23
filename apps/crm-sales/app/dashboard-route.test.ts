import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { openDashboardRoute } from './dashboard-route';

/**
 * The dashboard's tiles split two ways, and the split used to be untested.
 *
 * `imports` and `reports` are growth-operations screens; this application has no route for either,
 * so the dashboard pushed a path that landed on the not-found page. Nothing in the existing suite
 * rendered the dashboard signed in, so no test could see it. The function takes its two effects as
 * arguments precisely so the destination can be asserted here, without a browser or a router.
 */
function actions() {
  return { push: vi.fn(), openExternal: vi.fn() };
}

describe('openDashboardRoute', () => {
  it('sends the imports tile to growth-operations', () => {
    const spies = actions();
    openDashboardRoute('imports', spies);
    expect(spies.openExternal).toHaveBeenCalledWith(`${DEFAULT_APP_URLS['growth-operations']}/imports`);
    expect(spies.push).not.toHaveBeenCalled();
  });

  it('sends the reports tile to growth-operations', () => {
    const spies = actions();
    openDashboardRoute('reports', spies);
    expect(spies.openExternal).toHaveBeenCalledWith(`${DEFAULT_APP_URLS['growth-operations']}/reports`);
    expect(spies.push).not.toHaveBeenCalled();
  });

  it('pushes a route this application serves inside the application', () => {
    const spies = actions();
    openDashboardRoute('follow-ups', spies);
    expect(spies.push).toHaveBeenCalledWith('/follow-ups');
    expect(spies.openExternal).not.toHaveBeenCalled();
  });
});
