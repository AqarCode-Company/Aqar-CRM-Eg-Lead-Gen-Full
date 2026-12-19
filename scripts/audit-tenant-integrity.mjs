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

const parsedUrl = new URL(url);
const localHosts = new Set(['localhost', '127.0.0.1', 'postgres']);
const sslMode = parsedUrl.searchParams.get('sslmode');
if (!localHosts.has(parsedUrl.hostname) && sslMode !== 'verify-full') {
  console.error('Remote database audits require sslmode=verify-full. No database was contacted.');
  process.exit(2);
}

// Let node-postgres honor the URL's sslmode. Never override it with
// rejectUnauthorized=false, which would disable certificate verification.
const client = new pg.Client({ connectionString: url });

const quote = (identifier) => '"' + String(identifier).replaceAll('"', '""') + '"';
const qualified = (table) => `crm.${quote(table)}`;

/**
 * Application-level relationships verified against api/_lib/db.ts WRITE_RELATIONSHIPS
 * and db/migrations/0000_base_schema.sql. These links intentionally have no declared FK.
 * Keep this inventory in sync with the generic write validator.
 */
const applicationRelationships = [
  { child: 'companies', column: 'sector_id', parent: 'sectors', activeLookup: true },
  { child: 'companies', column: 'country_id', parent: 'countries', activeLookup: true },
  { child: 'companies', column: 'governorate_id', parent: 'regions', activeLookup: true },
  { child: 'companies', column: 'city_id', parent: 'regions', activeLookup: true },
  { child: 'companies', column: 'area_id', parent: 'regions', activeLookup: true },
  { child: 'companies', column: 'source_id', parent: 'sources', activeLookup: true },
  { child: 'companies', column: 'tag_ids', parent: 'tags', array: true },
  { child: 'contacts', column: 'company_id', parent: 'companies', activeParent: true },
  { child: 'opportunities', column: 'company_id', parent: 'companies', activeParent: true },
  { child: 'opportunities', column: 'sector_id', parent: 'sectors', activeLookup: true },
  { child: 'opportunities', column: 'stage_id', parent: 'pipeline_stages' },
  { child: 'activities', column: 'company_id', parent: 'companies', activeParent: true },
  { child: 'activities', column: 'contact_id', parent: 'contacts', activeParent: true, sameCompany: true },
  { child: 'activities', column: 'opportunity_id', parent: 'opportunities', activeParent: true, sameCompany: true },
  { child: 'attachments', column: 'company_id', parent: 'companies', activeParent: true },
  { child: 'attachments', column: 'opportunity_id', parent: 'opportunities', activeParent: true, sameCompany: true },
  { child: 'pipeline_stages', column: 'sector_id', parent: 'sectors', activeLookup: true },
  { child: 'regions', column: 'country_id', parent: 'countries', activeLookup: true },
  { child: 'regions', column: 'parent_id', parent: 'regions', activeLookup: true },
  { child: 'import_rows', column: 'batch_id', parent: 'import_batches' },
  { child: 'company_field_sources', column: 'company_id', parent: 'companies' },
];

const applicationConsistencyRules = [
  { child: 'campaign_targets', referenceColumn: 'contact_id', parent: 'contacts', childScopeColumn: 'company_id', parentScopeColumn: 'company_id' },
  { child: 'campaign_sends', referenceColumn: 'target_id', parent: 'campaign_targets', childScopeColumn: 'campaign_id', parentScopeColumn: 'campaign_id' },
  { child: 'campaign_sends', referenceColumn: 'step_id', parent: 'campaign_steps', childScopeColumn: 'campaign_id', parentScopeColumn: 'campaign_id' },
  { child: 'social_posts', referenceColumn: 'calendar_id', parent: 'social_calendars', childScopeColumn: 'account_id', parentScopeColumn: 'account_id' },
  { child: 'channel_messages', referenceColumn: 'conversation_id', parent: 'channel_conversations', childScopeColumn: 'channel_account_id', parentScopeColumn: 'channel_account_id' },
  { child: 'competitor_pricing_observations', referenceColumn: 'service_id', parent: 'competitor_services', childScopeColumn: 'competitor_id', parentScopeColumn: 'competitor_id' },
];

await client.connect();
try {
  await client.query('begin isolation level repeatable read read only');

  const tablesResult = await client.query(
    `select table_name,
            array_agg(column_name order by column_name) as columns,
            bool_or(column_name = 'workspace_id') as has_workspace_id,
            bool_or(column_name = 'is_deleted') as has_is_deleted,
            bool_or(column_name = 'is_active') as has_is_active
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


  const applicationFindings = [];
  for (const relationship of applicationRelationships) {
    const childFacts = tableFacts.get(relationship.child);
    const parentFacts = tableFacts.get(relationship.parent);
    if (!childFacts || !parentFacts) {
      throw new Error(`Application relationship references a missing table: ${relationship.child}.${relationship.column} -> ${relationship.parent}`);
    }
    if (!childFacts.columns.includes(relationship.column) || !parentFacts.columns.includes('id')) {
      throw new Error(`Application relationship references a missing column: ${relationship.child}.${relationship.column} -> ${relationship.parent}.id`);
    }
    if (relationship.activeParent && !parentFacts.columns.includes('is_deleted')) {
      throw new Error(`Active-parent rule requires ${relationship.parent}.is_deleted`);
    }
    if (relationship.activeLookup && !parentFacts.columns.includes('is_active')) {
      throw new Error(`Active lookup rule requires ${relationship.parent}.is_active`);
    }
    if (relationship.sameCompany && (!childFacts.columns.includes('company_id') || !parentFacts.columns.includes('company_id'))) {
      throw new Error(`Same-company rule requires company_id on ${relationship.child} and ${relationship.parent}`);
    }

    const child = qualified(relationship.child);
    const parent = qualified(relationship.parent);
    const relationSource = relationship.array
      ? `cross join lateral unnest(c.${quote(relationship.column)}) as relation(id)`
      : `cross join lateral (select c.${quote(relationship.column)} as id) as relation`;
    const base = `from ${child} c ${relationSource}
      left join ${parent} p on p.id = relation.id
      where relation.id is not null`;

    const orphanResult = await client.query(
      `select count(*)::text as count ${base} and p.id is null`,
    );
    const orphanRows = Number(orphanResult.rows[0].count);

    let crossWorkspaceRows = 0;
    if (childFacts.has_workspace_id && parentFacts.has_workspace_id) {
      const tenantResult = await client.query(
        `select count(*)::text as count ${base}
          and p.id is not null and c.workspace_id <> p.workspace_id`,
      );
      crossWorkspaceRows = Number(tenantResult.rows[0].count);
    }

    let softDeletedParentRows = 0;
    if (parentFacts.has_is_deleted) {
      const deletedResult = await client.query(
        `select count(*)::text as count ${base}
          and p.id is not null and p.is_deleted = true`,
      );
      softDeletedParentRows = Number(deletedResult.rows[0].count);
    }

    let inactiveParentRows = 0;
    if (relationship.activeLookup) {
      const inactiveResult = await client.query(
        `select count(*)::text as count ${base}
          and p.id is not null and coalesce(p.is_active, false) = false`,
      );
      inactiveParentRows = Number(inactiveResult.rows[0].count);
    }

    let crossCompanyRows = 0;
    if (relationship.sameCompany) {
      const companyResult = await client.query(
        `select count(*)::text as count ${base}
          and p.id is not null
          and p.company_id is distinct from c.company_id`,
      );
      crossCompanyRows = Number(companyResult.rows[0].count);
    }

    applicationFindings.push({
      childTable: relationship.child,
      childColumn: relationship.column,
      parentTable: relationship.parent,
      relationshipType: relationship.array ? 'array' : 'scalar',
      orphanRows,
      crossWorkspaceRows,
      softDeletedParentRows,
      inactiveParentRows,
      crossCompanyRows,
    });
  }

  const consistencyFindings = [];
  for (const rule of applicationConsistencyRules) {
    const childFacts = tableFacts.get(rule.child);
    const parentFacts = tableFacts.get(rule.parent);
    if (!childFacts || !parentFacts) {
      throw new Error(`Consistency rule references a missing table: ${rule.child}.${rule.referenceColumn} -> ${rule.parent}`);
    }
    if (!childFacts.columns.includes(rule.referenceColumn) ||
        !childFacts.columns.includes(rule.childScopeColumn) ||
        !parentFacts.columns.includes('id') ||
        !parentFacts.columns.includes(rule.parentScopeColumn)) {
      throw new Error(`Consistency rule references a missing column: ${rule.child} -> ${rule.parent}`);
    }

    const child = qualified(rule.child);
    const parent = qualified(rule.parent);
    const hasTenantColumns = childFacts.has_workspace_id && parentFacts.has_workspace_id;
    const crossWorkspaceCount = hasTenantColumns
      ? 'count(*) filter (where p.id is not null and c.workspace_id is distinct from p.workspace_id)::text'
      : "'0'::text";
    const softDeletedCount = parentFacts.has_is_deleted
      ? 'count(*) filter (where p.id is not null and p.is_deleted = true)::text'
      : "'0'::text";
    const result = await client.query(
      `select count(*) filter (where p.id is null)::text as orphan_count,
              count(*) filter (
                where p.id is not null
                  and c.${quote(rule.childScopeColumn)} is distinct from p.${quote(rule.parentScopeColumn)}
              )::text as mismatched_count,
              ${crossWorkspaceCount} as cross_workspace_count,
              ${softDeletedCount} as soft_deleted_count
         from ${child} c
         left join ${parent} p on p.id = c.${quote(rule.referenceColumn)}
        where c.${quote(rule.referenceColumn)} is not null`,
    );
    const orphanRows = Number(result.rows[0].orphan_count);
    const mismatchedRows = Number(result.rows[0].mismatched_count);
    const crossWorkspaceRows = Number(result.rows[0].cross_workspace_count);
    const softDeletedParentRows = Number(result.rows[0].soft_deleted_count);
    consistencyFindings.push({
      childTable: rule.child,
      childColumn: rule.referenceColumn,
      parentTable: rule.parent,
      invariant: `${rule.childScopeColumn} matches ${rule.parentScopeColumn}`,
      orphanRows,
      mismatchedRows,
      crossWorkspaceRows,
      softDeletedParentRows,
    });
  }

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

  const applicationTotals = applicationFindings.reduce((result, item) => ({
    orphanRows: result.orphanRows + item.orphanRows,
    crossWorkspaceRows: result.crossWorkspaceRows + item.crossWorkspaceRows,
    softDeletedParentRows: result.softDeletedParentRows + item.softDeletedParentRows,
    inactiveParentRows: result.inactiveParentRows + item.inactiveParentRows,
    crossCompanyRows: result.crossCompanyRows + item.crossCompanyRows,
  }), { orphanRows: 0, crossWorkspaceRows: 0, softDeletedParentRows: 0, inactiveParentRows: 0, crossCompanyRows: 0 });

  const consistencyTotals = consistencyFindings.reduce(
    (total, item) => total + item.orphanRows + item.mismatchedRows + item.crossWorkspaceRows + item.softDeletedParentRows,
    0,
  );

  console.log(JSON.stringify({
    mode: 'read-only',
    schema: 'crm',
    tablesDiscovered: tableFacts.size,
    foreignKeysAudited: findings.length,
    applicationRelationshipsAudited: applicationFindings.length,
    totals,
    applicationRelationshipTotals: applicationTotals,
    applicationConsistencyRulesAudited: consistencyFindings.length,
    applicationConsistencyViolations: consistencyTotals,
    findings: findings.filter((item) =>
      item.orphanRows || item.crossWorkspaceRows || item.softDeletedParentRows),
    applicationRelationshipFindings: applicationFindings.filter((item) =>
      item.orphanRows || item.crossWorkspaceRows || item.softDeletedParentRows || item.inactiveParentRows || item.crossCompanyRows),
    applicationConsistencyFindings: consistencyFindings.filter((item) => item.orphanRows || item.mismatchedRows || item.crossWorkspaceRows || item.softDeletedParentRows),
    note: 'Declared foreign keys and the schema-verified generic CRM relationship inventory are audited separately. Application consistency rules check same-parent and cross-workspace invariants for campaign targets/sends, social posts, channel messages, and competitor pricing. This does not cover arbitrary JSON, polymorphic, or external-service links.',
  }, null, 2));
} catch (error) {
  await client.query('rollback').catch(() => undefined);
  console.error('Tenant integrity audit failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
} finally {
  await client.end();
}
