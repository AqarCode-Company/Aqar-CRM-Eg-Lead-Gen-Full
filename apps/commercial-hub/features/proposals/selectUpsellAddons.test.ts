import { expect, it } from 'vitest';
import type { WebsiteAddon } from '@aqar/contracts/website-pricing';
import type { UpsellContext } from './proposalService';
import { selectUpsellAddons } from './selectUpsellAddons';

it('suggests only linked, priced add-ons not already included, with their reasons', () => {
  const context: UpsellContext = { companyId: 'c', includedAddonIds: ['owned'], coverage: {
    requirements: ['Pay', 'Pay again', 'Owned', 'Later', 'Unknown'],
    links: [{ requirement: 'Pay', systemId: 'pay' }, { requirement: 'Pay again', systemId: 'pay' },
      { requirement: 'Owned', systemId: 'owned' }, { requirement: 'Later', systemId: 'later' }],
    systems: ['pay', 'owned', 'later'].map(id => ({ id, nameAr: id, nameEn: id,
      stance: id === 'later' ? 'later' : 'build', service: { kind: 'addon', id, nameAr: id, nameEn: id, priceEgp: 20 } })),
  } };
  const addons = ['pay', 'owned', 'later', 'unlinked'].map(id => ({ id, priceEgp: 20 })) as WebsiteAddon[];
  expect(selectUpsellAddons(context, { plans: [], addons })).toEqual([{ addon: addons[0], requirements: ['Pay', 'Pay again'] }]);
  expect(selectUpsellAddons(context, { plans: [], addons: [{ ...addons[0]!, priceEgp: null }] })).toEqual([]);
});
