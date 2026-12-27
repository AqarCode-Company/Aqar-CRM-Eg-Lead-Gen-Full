import { describe, expect, it, vi } from 'vitest';
import { handleDbAction, handlePublicWebsitePricing, getDbPool, closeDbPool } from './db.js';
import type { EditableWebsitePlan, WebsitePlan, WebsitePricingChange } from '../../packages/contracts/src/website-pricing.js';

const testUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testUrl)('website pricing database and API', () => {
  it('serves the seeded site exactly, then uses one approved save for public read and audit', async () => {
    vi.stubEnv('DATABASE_URL', testUrl);
    vi.stubEnv('PRICING_ADMIN_UIDS', 'pricing-editor');
    vi.stubEnv('FIREBASE_API_KEY', 'pricing-test');
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, opts: { body: string }) => {
      const { idToken } = JSON.parse(opts.body);
      return Response.json({ users: [{ localId: idToken, email: `${idToken}@example.test`, emailVerified: true }] });
    }));
    const admin = { authorization: 'Bearer pricing-editor' };
    const unrelated = { authorization: 'Bearer pricing-other' };
    try {
      const initial = await handlePublicWebsitePricing();
      expect(initial.status).toBe(200);
      const original = initial.body as { version: number; plans: WebsitePlan[] };
      expect(original.version).toBe(1);
      expect(original.plans.map(({ id, priceEgp, deliveryDays }) => [id, priceEgp, deliveryDays])).toEqual([
        ['design', 8500, 10], ['start', 12900, 14], ['dashboard', 34000, 28], ['store', 72000, 45],
      ]);
      expect(Object.keys(original.plans[0]).sort()).toEqual(['deliveryDays', 'id', 'includesAr', 'includesEn', 'nameAr', 'nameEn', 'priceEgp']);
      expect((await handleDbAction('website-pricing-admin', {}, {})).status).toBe(401);
      expect((await handleDbAction('website-pricing-admin', {}, unrelated)).status).toBe(403);
      const current = await handleDbAction('website-pricing-admin', {}, admin);
      expect(current.status).toBe(200);
      const initialDesign = (current.body as { plans: EditableWebsitePlan[] }).plans[0];
      const draft = { ...initialDesign, priceEgp: 8519, deliveryDays: 11, nameAr: 'تصميم تجريبي', includesEn: ['Updated included item'] };
      expect((await handleDbAction('website-pricing-save', draft, unrelated)).status).toBe(403);
      const saved = await handleDbAction('website-pricing-save', draft, admin);
      expect(saved).toMatchObject({ status: 200, body: { changed: true, plan: { priceEgp: 8519, version: initialDesign.version + 1 } } });
      expect((await handleDbAction('website-pricing-save', draft, admin)).status).toBe(409);
      const published = (await handlePublicWebsitePricing()).body as { plans: WebsitePlan[] };
      const { version: _version, ...expectedPlan } = draft;
      expect(published.plans[0]).toEqual(expectedPlan);
      expect(published.plans.slice(1)).toEqual(original.plans.slice(1));
      expect((await handleDbAction('website-pricing-history', { id: 'design' }, unrelated)).status).toBe(403);
      const history = await handleDbAction('website-pricing-history', { id: 'design' }, admin);
      const changes = (history.body as { changes: WebsitePricingChange[] }).changes;
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ actorUid: 'pricing-editor', actorEmail: 'pricing-editor@example.test', before: { priceEgp: 8500 }, after: { priceEgp: 8519, deliveryDays: 11 }, changedAt: expect.any(Date) });
      expect((await handleDbAction('website-pricing-save', { ...draft, version: initialDesign.version + 1 }, admin)).body).toMatchObject({ changed: false });
      expect((await getDbPool().query('select count(*)::int as count from crm.website_pricing_history')).rows[0].count).toBe(1);
    } finally {
      // This database is the CI/disposable service. Restore the seeded plan for any other tests.
      await getDbPool().query("delete from crm.website_pricing_history where actor_uid = 'pricing-editor'");
      await getDbPool().query(`update crm.website_pricing_plans set price_egp=8500, delivery_days=10, version=1,
        name_ar='تصميم بس — من غير بناء', includes_en=array[
          'Five to six pages designed: home, about, services, work, contact, and one more if you need it',
          'A mobile layout for every page', 'A design system: colours, type, spacing and a reusable component library',
          'The source design file (Figma), ready to hand to any developer',
          'A handover document: sizes, fonts, button states and how each component behaves',
          'Two rounds of design revisions'] where id='design' and price_egp=8519`);
      await closeDbPool();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
