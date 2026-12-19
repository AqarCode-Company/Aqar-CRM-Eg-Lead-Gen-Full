#!/usr/bin/env node
/**
 * Read-only audit of declared CRM foreign keys and tenant boundaries.
 *
 * Usage:
 *   DATABASE_URL="..." bun run audit:tenant-integrity
 *
 * The script opens a REPEATABLE READ, READ ONLY transaction. It reports counts only:
 * no customer values, identifiers, or row samples are emitted and no data is modified.
 */
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required. No database was contacted.');
  process.exit(2);
}

const client = new pg.Client({
  connectionString: url,
  ssl: url.includes('sslmode=disable') ? undefined : { rejectUnauthorized: false },
});

const quote = (identifier) => '"' + String(identifier).replaceAll('"', '""') + '"';
const qualified = (table) => `crm.${quote(table)}`;

await client.connect();
try {
  await client.query('begin isolation level repeatable read read only');

  const tablesResult = await client.query(
    `select table_name,
            bool_or(column_name = 'workspace_id') as has_workspace_id,
            bool_or(column_name = 'is_deleted') as has_is_deleted
       from information_schema.columns
      where table_schema = 'crm'
      group by table_name`,
  );
  const tableFacts = new Map(tablesResult.rows.map((row) => [row.table_name, row]));

  const constraintsResult = await client.query(
    `select con.conname as constraint_name,
            child.relname as child_table,
            parent.relname as parent_table,
            to_json(array_agg(child_att.attname order by key.ordinality)) as child_columns,
            to_json(array_agg(parent_att.attname order by key.ordinality)) as parent_columns
       from pg_constraint con
       join pg_class child on child.oid = con.conrelid
       join pg_namespace child_ns on child_ns.oid = child.relnamespace
       join pg_class parent on parent.oid = con.confrelid
       join pg_namespace parent_ns on parent_ns.oid = parent.relnamespace
       cross join lateral unnest(con.conkey, con.confkey)
         with ordinality as key(child_attnum, parent_attnum, ordinality)
       join pg_attribute child_att
         on child_att.attrelid = child.oid and child_att.attnum = key.child_attnum
       join pg_attribute parent_att
         on parent_att.attrelid = parent.oid and parent_att.attnum = key.parent_attnum
      where con.contype = 'f'
        and child_ns.nspname = 'crm'
        and parent_ns.nspname = 'crm'
      group by con.oid, con.conname, child.relname, parent.relname
      order by child.relname, con.conname`,
  );

  const findings = [];
  for (const fk of constraintsResult.rows) {
    const child = qualified(fk.child_table);
    const parent = qualified(fk.parent_table);
    const joins = fk.child_columns.map((column, index) =>
      `p.${quote(fk.parent_columns[index])} = c.${quote(column)}`,
    );
    const populated = fk.child_columns.map((column) => `c.${quote(column)} is not null`);
    const base = `from ${child} c left join ${parent} p on ${joins.join(' and ')} where ${populated.join(' and ')}`;
    const parentKey = quote(fk.parent_columns[0]);

    const orphanResult = await client.query(
      `select count(*)::text as count ${base} and p.${parentKey} is null`,
    );
    const orphanCount = Number(orphanResult.rows[0].count);

    const childFacts = tableFacts.get(fk.child_table);
    const parentFacts = tableFacts.get(fk.parent_table);
    let crossWorkspaceCount = 0;
    if (childFacts?.has_workspace_id && parentFacts?.has_workspace_id) {
      const tenantResult = await client.query(
        `select count(*)::text as count ${base}
          and p.${parentKey} is not null
          and c.workspace_id <> p.workspace_id`,
      );
      crossWorkspaceCount = Number(tenantResult.rows[0].count);
    }

    let deletedParentCount = 0;
    if (parentFacts?.has_is_deleted) {
      const deletedResult = await client.query(
        `select count(*)::text as count ${base}
          and p.${parentKey} is not null
          and p.is_deleted = true`,
      );
      deletedParentCount = Number(deletedResult.rows[0].count);
    }

    findings.push({
      childTable: fk.child_table,
      constraint: fk.constraint_name,
      parentTable: fk.parent_table,
      orphanRows: orphanCount,
      crossWorkspaceRows: crossWorkspaceCount,
      softDeletedParentRows: deletedParentCount,
    });
  }

  await client.query('commit');
  const totals = findings.reduce((result, item) => ({
    orphanRows: result.orphanRows + item.orphanRows,
    crossWorkspaceRows: result.crossWorkspaceRows + item.crossWorkspaceRows,
    softDeletedParentRows: result.softDeletedParentRows + item.softDeletedParentRows,
  }), { orphanRows: 0, crossWorkspaceRows: 0, softDeletedParentRows: 0 });

  console.log(JSON.stringify({
    mode: 'read-only',
    schema: 'crm',
    tablesDiscovered: tableFacts.size,
    foreignKeysAudited: findings.length,
    totals,
    findings: findings.filter((item) =>
      item.orphanRows || item.crossWorkspaceRows || item.softDeletedParentRows),
    note: 'Only declared foreign keys are audited. Application-level relationships without database constraints require a separately maintained relationship inventory.',
  }, null, 2));
} catch (error) {
  await client.query('rollback').catch(() => undefined);
  console.error('Tenant integrity audit failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
} finally {
  await client.end();
}
