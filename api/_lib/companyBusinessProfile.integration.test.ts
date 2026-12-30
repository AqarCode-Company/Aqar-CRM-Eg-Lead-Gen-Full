import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { EMPTY_BUSINESS_PROFILE, EMPTY_HOSPITALITY_DISCOVERY } from '@aqar/contracts/business-profile';

describe.skipIf(!process.env.TEST_DATABASE_URL)('company business profile (PostgreSQL)', () => {
  const workspace = `profile-${randomUUID().slice(0, 8)}`;
  const companyId = `${workspace}-company`;
  const user = { uid: workspace, email: `${workspace}@example.invalid`, emailVerified: true };
  let api: typeof import('./companyBusinessProfile');

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    const pool = (await import('./db')).getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [workspace, user.email]);
    await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')", [`${workspace}-sector`, workspace]);
    await pool.query("insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')", [`${workspace}-country`, workspace]);
    await pool.query("insert into crm.companies (id, workspace_id, name_en, sector_id, country_id) values ($1, $2, 'Hostel', $3, $4)", [companyId, workspace, `${workspace}-sector`, `${workspace}-country`]);
    await pool.query("insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, stance, plan_id) values ($1, $2, $3, 'booking', 'حجز', 'Booking', 'direct_sales', 'build', 'start')", [`${workspace}-booking`, workspace, `${workspace}-sector`]);
    api = await import('./companyBusinessProfile');
  });

  it('records discovery without changing the company identity and detects stale edits', async () => {
    const initial = await api.companyBusinessProfileGet(user, { companyId });
    expect(initial.body).toEqual({ profile: EMPTY_BUSINESS_PROFILE });
    const profile = { ...EMPTY_BUSINESS_PROFILE, model: 'b2c', functionality: ['Direct booking'], budgetMin: 1000, budgetMax: 2000, currency: 'EGP' };
    const saved = await api.companyBusinessProfileSave(user, { companyId, profile });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ profile: { ...profile, version: 1 } });
    expect((await api.companyBusinessProfileGet(user, { companyId })).body).toEqual(saved.body);
    expect((await api.companyBusinessProfileSave(user, { companyId, profile })).status).toBe(409);
  });

  it('rejects an inverted budget, missing currency and an unknown company', async () => {
    expect((await api.companyBusinessProfileSave(user, { companyId, profile: { ...EMPTY_BUSINESS_PROFILE, budgetMin: 20, budgetMax: 10, currency: 'EGP' } })).status).toBe(400);
    expect((await api.companyBusinessProfileSave(user, { companyId, profile: { ...EMPTY_BUSINESS_PROFILE, budgetMin: 10 } })).status).toBe(400);
    expect((await api.companyBusinessProfileGet(user, { companyId: 'missing' })).status).toBe(404);
  });

  it('stores explicit links and returns the current system and published service', async () => {
    const current = await api.companyBusinessProfileGet(user, { companyId });
    const profile = (current.body as { profile: typeof EMPTY_BUSINESS_PROFILE }).profile;
    const updated = { ...profile, functionality: ['Direct booking'],
      requirementLinks: [{ requirement: 'Direct booking', systemId: `${workspace}-booking` }] };
    expect((await api.companyBusinessProfileSave(user, { companyId, profile: updated })).status).toBe(200);
    const result = await api.companyBusinessCoverage(user, { companyId });
    expect(result.body).toMatchObject({
      requirements: ['Direct booking'], links: updated.requirementLinks,
      systems: [{ id: `${workspace}-booking`, service: { kind: 'plan', id: 'start' } }],
    });
    expect((await api.companyBusinessProfileSave(user, { companyId, profile: {
      ...updated, version: updated.version + 1, requirementLinks: [{ requirement: 'Direct booking', systemId: 'missing' }],
    } })).status).toBe(400);
  });

  it('persists partial hospitality discovery separately from reviewed requirements', async () => {
    const current = await api.companyBusinessProfileGet(user, { companyId });
    const profile = (current.body as { profile: typeof EMPTY_BUSINESS_PROFILE }).profile;
    const next = { ...profile, hospitalityDiscovery: {
      ...EMPTY_HOSPITALITY_DISCOVERY, propertyType: 'boutique_hotel', rooms: 42,
      operationalProblems: 'Manual reservations',
    } };
    const saved = await api.companyBusinessProfileSave(user, { companyId, profile: next });
    expect(saved.status).toBe(200);
    expect((await api.companyBusinessProfileGet(user, { companyId })).body).toEqual(saved.body);
    expect(saved.body).toMatchObject({ profile: { hospitalityDiscovery: next.hospitalityDiscovery,
      functionality: profile.functionality, requirementLinks: profile.requirementLinks } });
    expect((await api.companyBusinessProfileSave(user, { companyId, profile: {
      ...next, hospitalityDiscovery: { ...next.hospitalityDiscovery, rooms: -1 },
    } })).status).toBe(400);
    const savedProfile = (saved.body as { profile: typeof next }).profile;
    const { hospitalityDiscovery: _discovery, ...legacy } = savedProfile;
    const legacySave = await api.companyBusinessProfileSave(user, { companyId, profile: legacy });
    expect(legacySave.status).toBe(200);
    expect(legacySave.body).toMatchObject({ profile: { hospitalityDiscovery: next.hospitalityDiscovery } });
    const updated = (legacySave.body as { profile: typeof next }).profile;
    const removed = await api.companyBusinessProfileSave(user, { companyId, profile: { ...updated, hospitalityDiscovery: null } });
    expect(removed.status).toBe(200);
    expect((removed.body as { profile: object }).profile).not.toHaveProperty('hospitalityDiscovery');
  });
});
