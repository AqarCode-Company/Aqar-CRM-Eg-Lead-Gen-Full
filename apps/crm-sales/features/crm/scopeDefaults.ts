import type { Region, Sector } from './types';

/**
 * What a new record starts with when the header already names a market and a place (BR-74).
 *
 * The header's choice is a default, never a lock: the lists still hold every type and every place
 * when nothing is picked, and a form can always be changed by hand.
 */

/** The types inside the market: the market itself when it is a type, or every type below it. */
export function sectorsInMarket(sectors: Sector[], market: string): Sector[] {
  if (!market) return sectors;
  const inside = sectors.filter((sector) => (sector.lineage ?? [sector.id]).includes(market));
  // A market the reference data does not know (an old link, a deleted niche) narrows nothing.
  return inside.length ? inside : sectors;
}

export interface PlaceDefaults {
  countryId: string;
  governorateId: string;
  cityId: string;
  areaId: string;
}

const EMPTY_PLACE: PlaceDefaults = { countryId: '', governorateId: '', cityId: '', areaId: '' };

/**
 * The country, governorate, city and area the header's place stands for. A place is a country id,
 * `<country>:<direction>` for one side of a country, or a region id at any level; a region is walked
 * up through its parents so that picking an area also fills its city and governorate.
 */
export function placeDefaults(
  place: string,
  regions: Region[],
  countryIds: ReadonlySet<string>,
): PlaceDefaults {
  if (!place) return EMPTY_PLACE;
  const cut = place.lastIndexOf(':');
  const id = cut > 0 ? place.slice(0, cut) : place;
  if (countryIds.has(id)) return { ...EMPTY_PLACE, countryId: id };

  const byId = new Map(regions.map((region) => [region.id, region]));
  const picked = byId.get(id);
  if (!picked) return EMPTY_PLACE;
  const result: PlaceDefaults = { ...EMPTY_PLACE, countryId: picked.countryId };
  const seen = new Set<string>();
  for (let region: Region | undefined = picked; region && !seen.has(region.id); region = region.parentId ? byId.get(region.parentId) : undefined) {
    seen.add(region.id);
    if (region.level === 'governorate') result.governorateId = region.id;
    else if (region.level === 'city') result.cityId = region.id;
    else if (region.level === 'area') result.areaId = region.id;
  }
  return result;
}
