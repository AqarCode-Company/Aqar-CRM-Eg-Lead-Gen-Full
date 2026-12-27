/**
 * The market and the place a list is read for, picked once in the header and carried in the URL.
 *
 * `market` is any row of the market tree: a type, a niche or a business, and the last two mean every
 * type under them. `place` is a country, a governorate, a city or an area, or one direction of a
 * country written `<country id>:<direction>`. Both are matched inside the caller's workspace only, so
 * an id from another workspace matches nothing.
 */
const DIRECTIONS = new Set(['north', 'east', 'south', 'west', 'center']);

const identifier = (value: unknown): string => (typeof value === 'string' && value.length <= 200 ? value.trim() : '');

/** A place taken apart: a country or a region, or a country and one direction of it. */
export function parsePlace(value: unknown): { id: string; direction: string | null } {
  const place = identifier(value);
  const cut = place.lastIndexOf(':');
  return cut > 0 && DIRECTIONS.has(place.slice(cut + 1))
    ? { id: place.slice(0, cut), direction: place.slice(cut + 1) }
    : { id: place, direction: null };
}

/**
 * The clauses for a statement whose `$1` is the workspace and whose company columns are on `alias`.
 *
 * @param add appends one parameter and returns its placeholder
 */
export function scopeClauses(
  scope: { market?: unknown; place?: unknown },
  alias: string,
  add: (value: unknown) => string,
): string[] {
  const clauses: string[] = [];

  const market = identifier(scope.market);
  if (market) {
    const p = add(market);
    clauses.push(
      `${alias}.sector_id in (
         select s.id from crm.sectors s
           left join crm.sectors niche on niche.id = s.parent_id and niche.workspace_id = s.workspace_id
          where s.workspace_id = $1 and ${p} in (s.id, s.parent_id, niche.parent_id))`,
    );
  }

  // A company can be stored with its city or its area alone, so the governorate is read through them.
  const governorate = `coalesce(${alias}.governorate_id, (
    select coalesce(city.parent_id, area_city.parent_id)
      from (select 1) one
      left join crm.regions city on city.workspace_id = $1 and city.id = ${alias}.city_id
      left join crm.regions area on area.workspace_id = $1 and area.id = ${alias}.area_id
      left join crm.regions area_city on area_city.workspace_id = $1 and area_city.id = area.parent_id))`;
  const { id: place, direction: side } = parsePlace(scope.place);
  if (side) {
    const country = add(place);
    const direction = add(side);
    clauses.push(
      `${governorate} in (
         select r.id from crm.regions r
          where r.workspace_id = $1 and r.country_id = ${country} and r.direction = ${direction})`,
    );
  } else if (place) {
    const p = add(place);
    const city = `coalesce(${alias}.city_id, (
      select area.parent_id from crm.regions area where area.workspace_id = $1 and area.id = ${alias}.area_id))`;
    clauses.push(`${p} in (${alias}.country_id, ${governorate}, ${city}, ${alias}.area_id)`);
  }
  return clauses;
}
