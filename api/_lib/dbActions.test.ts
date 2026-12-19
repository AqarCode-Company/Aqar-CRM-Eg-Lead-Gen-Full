import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DB_ACTIONS } from './dbActions';

/**
 * The action list the OpenAPI document publishes has to be the list the server answers. Without this,
 * the document is a claim about the code rather than a description of it - which is exactly how the
 * previous specification came to describe an API that did not exist.
 */
describe('DB_ACTIONS', () => {
  it('is the same list, in the same order, as the switch in db.ts', () => {
    const source = readFileSync('api/_lib/db.ts', 'utf8');
    const start = source.indexOf('switch (action) {');
    const end = source.indexOf('default:', start);
    const fromCode = [...source.slice(start, end).matchAll(/\n\s*case '([a-z0-9-]+)':/g)].map((match) => match[1]);
    expect(fromCode.length).toBeGreaterThan(100);
    expect([...DB_ACTIONS]).toEqual(fromCode);
  });
});
