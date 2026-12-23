import type pg from 'pg';

/**
 * Seed ids in the one-off loaders.
 *
 * `crm.*` primary keys are `id` alone and id ownership is enforced across workspaces, so the app
 * writes seed rows as `<workspace>_<seed_id>` (see `seedDocumentId` in the app, and migration
 * `0039_tenant_seed_ids` which rewrote the rows seeded before that change). These loaders wrote the
 * bare ids, which after 0039 point at rows the workspace does not have: the company lands with a
 * sector, country or governorate that resolves to nothing, and nothing stops it because those
 * columns carry no foreign key.
 *
 * So: qualify every seed id the same way the app does, and refuse to write when the database has
 * 0039 but the ids in hand are not qualified. A loader that cannot prove its ids resolve stops.
 */
export const TENANT_SEED_MIGRATION = '0039_tenant_seed_ids';

/** A seed id is `<prefix><base>`; the prefix is the country id without its own `ctr_*` suffix. */
export function seedPrefix(countryId: string | null | undefined): string {
  if (!countryId) return '';
  const index = countryId.lastIndexOf('_ctr_');
  return index >= 0 ? countryId.slice(0, index + 1) : '';
}

const SAFE_SEED_ID = /^[A-Za-z0-9_-]{1,96}$/;

/**
 * The ids below are interpolated into SQL in these scripts, so the shape is checked rather than
 * trusted: a country row whose id carried a quote would otherwise be a way into the statement.
 */
export function qualifiedSeedId(prefix: string, baseId: string): string {
  const id = `${prefix}${baseId}`;
  if (!SAFE_SEED_ID.test(id)) throw new Error(`seed id is not a safe identifier: ${JSON.stringify(id)}`);
  return id;
}

export type SeedState = {
  workspaceId: string;
  /** `''` for a workspace that has not been migrated, `<workspace>_` once it has. */
  prefix: string;
  applied: string[];
  migrated: boolean;
};

/**
 * Reads what the database says about this workspace: whether 0039 is applied, and the id shape its
 * seed rows have. The country row is the witness - it is the row the prefix is derived from.
 */
export async function readSeedState(client: pg.Client, workspaceId: string): Promise<SeedState> {
  const ledger = await client.query("select to_regclass('crm.schema_migrations') is not null as present");
  const applied: string[] = ledger.rows[0]?.present
    ? (await client.query('select version from crm.schema_migrations')).rows.map((row: { version: string }) => row.version)
    : [];
  const country = await client.query(
    'select id from crm.countries where workspace_id = $1 order by code limit 1',
    [workspaceId],
  );
  const prefix = seedPrefix(country.rows[0]?.id ?? null);
  return {
    workspaceId,
    prefix,
    applied,
    migrated: applied.includes(TENANT_SEED_MIGRATION),
  };
}

/**
 * Refuse before the first write: a migrated workspace only accepts qualified ids, and a workspace
 * whose country row is missing gives no prefix to qualify with.
 */
export function assertSeedIdsResolve(state: SeedState, ids: string[]): void {
  if (!state.migrated) return;
  if (!state.prefix) {
    throw new Error(
      `workspace ${state.workspaceId} is on ${TENANT_SEED_MIGRATION} but has no country row to derive a prefix from; ` +
        'refusing to write ids that would not resolve',
    );
  }
  const bare = ids.filter((id) => !id.startsWith(state.prefix));
  if (bare.length > 0) {
    throw new Error(
      `workspace ${state.workspaceId} is on ${TENANT_SEED_MIGRATION}, so seed ids must start with ` +
        `"${state.prefix}"; refusing to write ${bare.slice(0, 5).join(', ')}${bare.length > 5 ? ` and ${bare.length - 5} more` : ''}`,
    );
  }
}
