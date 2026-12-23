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
    const firstPath = 'apps/app-a/features/crm/location.ts';
    const secondPath = 'apps/app-b/features/crm/location.ts';
    const paths = [firstPath, secondPath];
    for (const path of paths) {
      const absolute = join(root, path);
      await mkdir(join(absolute, '..'), { recursive: true });
      await writeFile(absolute, path === firstPath ? 'intentional version' : 'shared version');
    }

    const exemptions: Record<string, string> = {
      [firstPath]: 'app-specific migration',
    };
    expect(isExempt(firstPath, exemptions)).toBe(true);
    expect(compareCrmCopies(paths.map((path) => join(root!, path)), root, ['location.ts'], exemptions).problems)
      .toEqual([]);

    const thirdPath = 'apps/app-c/features/crm/location.ts';
    const thirdAbsolute = join(root, thirdPath);
    await mkdir(join(thirdAbsolute, '..'), { recursive: true });
    await writeFile(thirdAbsolute, 'unexpected drift');

    expect(compareCrmCopies([...paths, thirdPath].map((path) => join(root!, path)), root, ['location.ts'], exemptions).problems)
      .toHaveLength(1);
  });
});
