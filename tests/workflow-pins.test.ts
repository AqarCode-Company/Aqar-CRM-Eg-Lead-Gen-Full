/**
 * Every action a workflow runs is named by its commit.
 *
 * A tag can be moved to other code by whoever owns the action, and the workflows here hold deploy and
 * database tokens. Dependabot raises the commit and the version comment together.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '..', '.github', 'workflows');

describe('workflow actions', () => {
  it('are pinned to a full commit, with the version beside it', () => {
    const loose = readdirSync(DIR)
      .filter((file) => /\.ya?ml$/.test(file))
      .flatMap((file) =>
        readFileSync(join(DIR, file), 'utf8')
          .split('\n')
          .flatMap((line, index) => {
            const used = /^\s*(?:-\s*)?uses:\s*(\S+)(.*)$/.exec(line);
            if (!used || used[1]?.startsWith('./')) return [];
            return /@[0-9a-f]{40}$/.test(used[1] ?? '') && /#\s*v\d/.test(used[2] ?? '') ? [] : [`${file}:${index + 1} ${used[1]}`];
          }),
      );
    expect(loose).toEqual([]);
  });
});
