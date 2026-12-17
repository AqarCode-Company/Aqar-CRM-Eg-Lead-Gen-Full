import { afterEach, describe, expect, it, vi } from 'vitest';
import { canManageWebsitePricing, websitePricingAdmin } from './websitePricing.js';

const human = { uid: 'verified-owner', emailVerified: true, email: 'owner@example.test' };
const pool = () => { throw new Error('A denied or invalid call must not open a database connection'); };
afterEach(() => vi.unstubAllEnvs());

describe('website pricing admin boundary', () => {
  it('fails closed without an explicit UID and never grants a token or an unverified user', async () => {
    vi.stubEnv('PRICING_ADMIN_UIDS', '');
    expect(canManageWebsitePricing(human, null)).toBe(false);
    vi.stubEnv('PRICING_ADMIN_UIDS', ' other-owner, verified-owner ,, ');
    expect(canManageWebsitePricing(human, null)).toBe(true);
    expect(canManageWebsitePricing({ ...human, uid: 'another-workspace' }, null)).toBe(false);
    expect(canManageWebsitePricing({ ...human, emailVerified: false }, null)).toBe(false);
    expect(canManageWebsitePricing(human, 'token-with-admin-scope')).toBe(false);
    for (const action of ['read', 'history', 'save'] as const) {
      expect((await websitePricingAdmin(pool, human, 'token-with-admin-scope', action, {})).status).toBe(403);
    }
  });

  it('rejects malformed edits and rejects assigning money or identity to another field', async () => {
    vi.stubEnv('PRICING_ADMIN_UIDS', human.uid);
    const valid = { id: 'design', nameEn: 'Name', nameAr: 'اسم', priceEgp: 1000, deliveryDays: 4, includesEn: ['Item'], includesAr: ['بند'], version: 1 };
    for (const patch of [
      { id: 'new-tier' }, { priceEgp: 0 }, { priceEgp: '1000' }, { priceEgp: 1.75 }, { version: 0 }, { deliveryDays: 0 },
      { nameEn: ' ' }, { includesAr: [] }, { includesEn: [' '] }, { priceUsd: 99 }, { actorUid: 'forged-owner' },
    ]) {
      expect((await websitePricingAdmin(pool, human, null, 'save', { ...valid, ...patch })).status).toBe(400);
    }
  });
});
