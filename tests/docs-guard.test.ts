import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDocs } from '../scripts/check-docs.mjs';

function fixture(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'aqar-docs-guard-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

describe('documentation guard', () => {
  it('fails when its Markdown scope matches no files', () => {
    const result = checkDocs(fixture());
    expect(result.errors).toContain('documentation scope matched no Markdown files');
  });

  it('rejects a broken relative link and accepts a valid document', () => {
    const invalid = checkDocs(fixture({ 'docs/index.md': '[missing](./missing.md)\\n' }));
    expect(invalid.errors).toContain('docs/index.md: broken link -> ./missing.md');

    const valid = checkDocs(fixture({ 'docs/index.md': '# Docs\\n\\nA valid document.\\n' }));
    expect(valid.errors).toEqual([]);
    expect(valid.mdFiles).toHaveLength(1);
  });

  it('rejects a document the index does not list', () => {
    const files = { 'docs/README.md': '[one](./one.md#part)\n', 'docs/one.md': '# One\n' };
    expect(checkDocs(fixture(files)).errors).toEqual([]);
    expect(checkDocs(fixture({ ...files, 'docs/a/two.md': '# Two\n' })).errors).toEqual(['docs/a/two.md: not listed in docs/README.md']);
  });
});
