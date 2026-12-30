import { describe, expect, it, vi } from 'vitest';
import { handleDbAction, handlePublicWebsitePricing, getDbPool, closeDbPool } from './db.js';
import type { EditableWebsiteAddon, WebsiteAddon } from '../../packages/contracts/src/website-pricing.js';
import { KIT } from '../../apps/commercial-hub/features/websites/websitesData.js';

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)('published website add-ons', () => {
  it('keeps all kit IDs, protects the floor, audits changes and keeps private fields out of the public payload', async () => {
    vi.stubEnv('DATABASE_URL', testUrl);
    vi.stubEnv('PRICING_ADMIN_UIDS', 'addon-editor');
    vi.stubEnv('FIREBASE_API_KEY', 'pricing-test');
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, opts: { body: string }) => {
      const { idToken } = JSON.parse(opts.body);
      return Response.json({ users: [{ localId: idToken, email: `${idToken}@example.test`, emailVerified: true }] });
    }));
    const admin = { authorization: 'Bearer addon-editor' };
    const visitor = { authorization: 'Bearer addon-visitor' };
    const addonId = 'addon:social-monthly';
    let original: EditableWebsiteAddon | undefined;
    try {
      const result = await handleDbAction('website-addons-admin', {}, admin);
      const { addons } = result.body as { addons: EditableWebsiteAddon[] };
      expect(addons.map(({ id }) => id).sort()).toEqual(KIT.addons.map(({ id }) => id).sort());
      original = addons.find(({ id }) => id === addonId);
      if (!original) throw new Error('Social add-on missing');
      expect(original).toMatchObject({ floorEgp:8000, priceEgp:15000, highEgp:25000, unit:'per_month', unitSuffixAr:'شهريًا' });
      const { priceEgp: _price, unit: _unit, floorEgp: _floor, highEgp: _high, unitSuffixEn: _en, unitSuffixAr: _ar, ...edit } = original;
      expect(await handleDbAction('website-addons-save', {...edit, priceEgp:9000}, visitor)).toMatchObject({status:403});
      expect(await handleDbAction('website-addons-save', {...edit, priceEgp:7999}, admin)).toMatchObject({status:400,body:{code:'below_floor'}});
      expect(await handleDbAction('website-addons-save', {...edit, priceEgp:9000, unit:'per_hour'}, admin)).toMatchObject({status:400});
      const saved = await handleDbAction('website-addons-save', {...edit, priceEgp:15123, includesEn:['Managed account']}, admin);
      expect(saved).toMatchObject({status:200,body:{addon:{unit:'per_month',priceEgp:15123}}});
      expect(await handleDbAction('website-addons-save', {...edit, priceEgp:15124}, admin)).toMatchObject({status:409});
      const publicRows = (await handlePublicWebsitePricing()).body as { addons: WebsiteAddon[] };
      const row = publicRows.addons.find(({ id }) => id === addonId);
      expect(row).toMatchObject({unitSuffixEn:'per month', priceEgp:15123, includesEn:['Managed account']});
      expect(row).not.toHaveProperty('floorEgp');
      expect(row).not.toHaveProperty('version');
      expect(await handleDbAction('website-addons-history', {id:addonId}, visitor)).toMatchObject({status:403});
      expect(await handleDbAction('website-addons-history', {id:addonId}, admin)).toMatchObject({status:200,body:{changes:[{actorEmail:'addon-editor@example.test', before:{priceEgp:15000},after:{priceEgp:15123}}]}});
      expect(await handleDbAction('website-addons-save', {...edit, version:original.version+1, priceEgp:null}, admin)).toMatchObject({status:200,body:{addon:{priceEgp:null}}});
      const rulesEdit = { ...edit, version: original.version + 2, priceEgp: null,
        requiresIds: ['addon:maintenance'], excludesIds: ['addon:animation'] };
      expect(await handleDbAction('website-addons-save', { ...rulesEdit, requiresIds: [addonId] }, admin))
        .toMatchObject({ status: 400, body: { code: 'invalid_rules' } });
      expect(await handleDbAction('website-addons-save', { ...rulesEdit, excludesIds: ['addon:maintenance'] }, admin))
        .toMatchObject({ status: 400, body: { code: 'invalid_rules' } });
      expect(await handleDbAction('website-addons-save', rulesEdit, admin))
        .toMatchObject({ status: 200, body: { addon: { requiresIds: ['addon:maintenance'], excludesIds: ['addon:animation'] } } });
      expect((await handlePublicWebsitePricing()).body).toMatchObject({
        addons: expect.arrayContaining([expect.objectContaining({ id: addonId, requiresIds: ['addon:maintenance'] })]),
      });
      expect(await handleDbAction('website-addons-save', rulesEdit, admin)).toMatchObject({ status: 409 });
    } finally {
      if (original) {
        await getDbPool().query('delete from crm.website_addon_selection_rules where addon_id=$1', [addonId]);
        await getDbPool().query("delete from crm.website_pricing_addon_history where addon_id=$1 and actor_uid='addon-editor'", [addonId]);
        await getDbPool().query('update crm.website_pricing_addons set price_egp=$2, includes_en=$3, version=$4 where id=$1', [addonId, original.priceEgp, original.includesEn, original.version]);
      }
      await closeDbPool();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
