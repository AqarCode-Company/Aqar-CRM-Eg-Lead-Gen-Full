#!/usr/bin/env node
/**
 * Read-only audit of declared CRM foreign keys and tenant boundaries.
 *
 * Usage:
 *   DATABASE_URL="..." pnpm run audit:tenant-integrity
 *
 * The script opens a REPEATABLE READ, READ ONLY transaction. It reports counts only:
 * no customer values, identifiers, or row samples are emitted and no data is modified.
 */
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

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
const client = new pg.Client(pgConnectionOptions(url));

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
  { child: 'competitor_evidence_links', column: 'source_id', parent: 'evidence_sources' },
  { child: 'competitor_services', column: 'competitor_id', parent: 'competitors', activeParent: true },
  { child: 'competitor_findings', column: 'competitor_id', parent: 'competitors', activeParent: true },
  { child: 'competitor_findings', column: 'evidence_source_ids', parent: 'evidence_sources', array: true },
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

  // Domain invariants that cannot be represented by a single generic FK.
  // These are aggregate-only checks; no row values or identifiers are emitted.
  const requireColumns = (table, columns) => {
    const facts = tableFacts.get(table);
    if (!facts || columns.some((column) => !facts.columns.includes(column))) {
      throw new Error(`Domain audit requires ${table} columns: ${columns.join(', ')}`);
    }
  };
  requireColumns('companies', ['workspace_id', 'country_id', 'governorate_id', 'city_id', 'area_id']);
  requireColumns('regions', ['workspace_id', 'country_id', 'parent_id', 'level']);
  requireColumns('opportunities', ['workspace_id', 'sector_id', 'stage_id', 'stage_code']);
  requireColumns('pipeline_stages', ['workspace_id', 'sector_id', 'code']);

  const domainFindings = [];
  const companyRegionResult = await client.query(
    `select
       count(*) filter (where
         (c.governorate_id is not null and (
           g.id is null or g.level is distinct from 'governorate'
           or g.country_id is distinct from c.country_id or g.parent_id is not null
         ))
         or (c.city_id is not null and (
           city.id is null or city.level is distinct from 'city'
           or city.country_id is distinct from c.country_id
           or city.parent_id is null or city_parent.id is null
           or city_parent.level is distinct from 'governorate'
           or city_parent.country_id is distinct from c.country_id
           or (c.governorate_id is not null and city.parent_id is distinct from c.governorate_id)
         ))
         or (c.area_id is not null and (
           area.id is null or area.level is distinct from 'area'
           or area.country_id is distinct from c.country_id
           or c.city_id is null or area.parent_id is distinct from c.city_id
         ))
       )::text as mismatched_rows,
       count(*) filter (where
         (g.id is not null and g.workspace_id is distinct from c.workspace_id)
         or (city.id is not null and city.workspace_id is distinct from c.workspace_id)
         or (city_parent.id is not null and city_parent.workspace_id is distinct from c.workspace_id)
         or (area.id is not null and area.workspace_id is distinct from c.workspace_id)
       )::text as cross_workspace_rows
     from crm.companies c
     left join crm.regions g on g.id = c.governorate_id
     left join crm.regions city on city.id = c.city_id
     left join crm.regions city_parent on city_parent.id = city.parent_id
     left join crm.regions area on area.id = c.area_id
    where c.governorate_id is not null or c.city_id is not null or c.area_id is not null`,
  );
  domainFindings.push({
    rule: 'company_region_hierarchy',
    mismatchedRows: Number(companyRegionResult.rows[0].mismatched_rows),
    crossWorkspaceRows: Number(companyRegionResult.rows[0].cross_workspace_rows),
  });

  const regionHierarchyResult = await client.query(
    `select
       count(*) filter (where
         r.level not in ('governorate', 'city', 'area')
         or (r.level = 'governorate' and r.parent_id is not null)
         or (r.level = 'city' and (
           r.parent_id is null or p.id is null or p.level is distinct from 'governorate'
           or p.country_id is distinct from r.country_id
         ))
         or (r.level = 'area' and (
           r.parent_id is null or p.id is null or p.level is distinct from 'city'
           or p.country_id is distinct from r.country_id
         ))
       )::text as mismatched_rows,
       count(*) filter (where p.id is not null and p.workspace_id is distinct from r.workspace_id)::text as cross_workspace_rows
     from crm.regions r
     left join crm.regions p on p.id = r.parent_id
    where r.parent_id is not null or r.level not in ('governorate', 'city', 'area')`,
  );
  domainFindings.push({
    rule: 'region_parent_hierarchy',
    mismatchedRows: Number(regionHierarchyResult.rows[0].mismatched_rows),
    crossWorkspaceRows: Number(regionHierarchyResult.rows[0].cross_workspace_rows),
  });

  const opportunityStageResult = await client.query(
    `select
       count(*) filter (where
         s.id is null or s.sector_id is distinct from o.sector_id
         or s.code is distinct from o.stage_code
       )::text as mismatched_rows,
       count(*) filter (where s.id is not null and s.workspace_id is distinct from o.workspace_id)::text as cross_workspace_rows
     from crm.opportunities o
     left join crm.pipeline_stages s on s.id = o.stage_id
    where o.stage_id is not null`,
  );
  domainFindings.push({
    rule: 'opportunity_stage_sector_and_code',
    mismatchedRows: Number(opportunityStageResult.rows[0].mismatched_rows),
    crossWorkspaceRows: Number(opportunityStageResult.rows[0].cross_workspace_rows),
  });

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
  const domainTotals = domainFindings.reduce(
    (total, item) => total + item.mismatchedRows + item.crossWorkspaceRows,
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
    applicationDomainRulesAudited: domainFindings.length,
    applicationDomainViolations: domainTotals,
    findings: findings.filter((item) =>
      item.orphanRows || item.crossWorkspaceRows || item.softDeletedParentRows),
    applicationRelationshipFindings: applicationFindings.filter((item) =>
      item.orphanRows || item.crossWorkspaceRows || item.softDeletedParentRows || item.inactiveParentRows || item.crossCompanyRows),
    applicationConsistencyFindings: consistencyFindings.filter((item) => item.orphanRows || item.mismatchedRows || item.crossWorkspaceRows || item.softDeletedParentRows),
    applicationDomainFindings: domainFindings.filter((item) => item.mismatchedRows || item.crossWorkspaceRows),
    note: 'Declared foreign keys, schema-verified generic CRM relationships, feature consistency rules, and domain-level region/pipeline invariants are audited separately. All output is aggregate-only and read-only. Arbitrary JSON, polymorphic, or external-service links remain outside this inventory.',
  }, null, 2));
} catch (error) {
  await client.query('rollback').catch(() => undefined);
  console.error('Tenant integrity audit failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
} finally {
  await client.end();
}
