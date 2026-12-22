import { describe, expect, it } from 'vitest';
import { DB_ACTIONS as GENERATED_ACTIONS } from '@aqar/contracts';
import { DB_ACTIONS as SERVER_ACTIONS } from '../api/_lib/dbActions';

/**
 * The shared contract package is generated from the server list
 * (scripts/generate-contracts.mjs), never hand-maintained. This fails the run
 * the moment the generated copy and the server source disagree, in either
 * content or order - the same standard dbActions.test.ts applies to db.ts.
 */
describe('@aqar/contracts DbAction list', () => {
  it('is the same list, in the same order, as the server DB_ACTIONS', () => {
    expect([...GENERATED_ACTIONS]).toEqual([...SERVER_ACTIONS]);
  });

  it('has no duplicate actions', () => {
    expect(new Set(GENERATED_ACTIONS).size).toBe(GENERATED_ACTIONS.length);
  });
});
