import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compareCrmCopies, isExempt } from '../scripts/check-crm-copies.mjs';

describe('CRM copy drift exemptions', () => {
  let root: string | undefined;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  it('applies an exemption to one app copy while still comparing other copies', async () => {
    root = await mkdtemp(join(tmpdir(), 'crm-copy-check-'));
    const paths = [
      'apps/app-a/features/crm/location.ts',
      'apps/app-b/features/crm/location.ts',
    ];
    for (const path of paths) {
      const absolute = join(root, path);
      await mkdir(join(absolute, '..'), { recursive: true });
      await writeFile(absolute, path.includes('app-a') ? 'intentional version' : 'shared version');
    }

    const exemptions = { 'apps/app-a/features/crm/location.ts': 'app-specific migration' };
    expect(isExempt(paths[0], exemptions)).toBe(true);
    expect(compareCrmCopies(paths.map((path) => join(root, path)), root, ['location.ts'], exemptions).problems)
      .toEqual([]);

    const thirdPath = 'apps/app-c/features/crm/location.ts';
    const thirdAbsolute = join(root, thirdPath);
    await mkdir(join(thirdAbsolute, '..'), { recursive: true });
    await writeFile(thirdAbsolute, 'unexpected drift');

    expect(compareCrmCopies([...paths, thirdPath].map((path) => join(root!, path)), root, ['location.ts'], exemptions).problems)
      .toHaveLength(1);
  });
});
