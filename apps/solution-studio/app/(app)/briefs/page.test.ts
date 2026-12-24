import { describe, expect, it, vi } from 'vitest';

/**
 * The old briefs address.
 *
 * `/briefs` is in links people already have - the app's home, the journey spec, anything a colleague
 * saved - so it redirects to the workspace rather than disappearing. One address for one screen: a
 * second copy would drift from the first the moment either changed.
 */
const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({ redirect: nav.redirect }));

const { default: BriefsPage } = await import('./page');

describe('/briefs', () => {
  it('sends the old address to the solution workspace', () => {
    expect(() => BriefsPage()).toThrow('redirect:/solutions');
    expect(nav.redirect).toHaveBeenCalledWith('/solutions');
  });
});
