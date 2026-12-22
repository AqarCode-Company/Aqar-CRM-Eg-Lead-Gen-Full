import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_CAMPAIGN_TARGETS } from './campaignService';

/**
 * A campaign must never be saved with an audience that is not the one on screen.
 *
 * `saveDraft` used to persist `targetList.slice(0, 1000)`, so a selection of 1,400 targets was
 * saved as 1,000 with no message and no record of the 400 that were dropped. The fix is a stated
 * limit: refuse the save above it, persist everything below it.
 *
 * The view is a large screen that needs auth, i18n, a router and the data layer to render, so the
 * rule is pinned where it can be read without all of that: the source itself, in the same spirit
 * as the style guard's "keeps the proof page free of styling". It fails on the old line and passes
 * on the new one.
 */
/**
 * Read the view from wherever the runner started.
 *
 * The root Vitest run starts at the repository root and the app's own run starts in the app, so
 * the file is looked for on the way up instead of assuming one working directory. `import.meta.url`
 * is not a file URL under the transform, which is why this is not a `new URL(...)`.
 */
function readView(): string {
  const relative = ['apps/growth-operations/features/campaigns/CampaignsView.tsx', 'features/campaigns/CampaignsView.tsx'];
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    for (const candidate of relative) {
      const path = join(dir, candidate);
      if (existsSync(path)) return readFileSync(path, 'utf8');
    }
    dir = dirname(dir);
  }
  throw new Error(`CampaignsView.tsx not found from ${process.cwd()}`);
}

const view = readView();

describe('the campaign audience limit', () => {
  it('is a stated number the view reads, not a literal in the save call', () => {
    expect(MAX_CAMPAIGN_TARGETS).toBe(1000);
    expect(view).toContain('targetList.length > MAX_CAMPAIGN_TARGETS');
  });

  it('never slices the audience into the save payload', () => {
    expect(view).not.toMatch(/targetList\.slice\(\s*0\s*,\s*1000\s*\)/);
    expect(view).toContain('targets: targetList.map(');
  });

  it('shows the operator why the save was refused', () => {
    expect(view).toContain("setError(t('campaigns.tooManyTargets'))");
  });
});
