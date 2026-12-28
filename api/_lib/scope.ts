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

/** The rows of `alias` filed under the market, or under anything below it. */
export function marketClause(value: unknown, alias: string, add: (value: unknown) => string): string[] {
  const market = identifier(value);
  if (!market) return [];
  const p = add(market);
  return [
    `${alias}.sector_id in (
       select s.id from crm.sectors s
         left join crm.sectors niche on niche.id = s.parent_id and niche.workspace_id = s.workspace_id
        where s.workspace_id = $1 and ${p} in (s.id, s.parent_id, niche.parent_id))`,
  ];
}

/**
 * The rows of `alias` that apply to the market: filed under it, under anything below it, or under the
 * niche or business above it. What a niche knows (its systems, packages, offers, pains) holds for every
 * type inside it, so a hostel is shown the systems of the hospitality niche it belongs to (BR-73).
 */
export function marketAppliesClause(value: unknown, alias: string, add: (value: unknown) => string): string[] {
  const market = identifier(value);
  if (!market) return [];
  const p = add(market);
  return [
    `(${alias}.sector_id in (
        select s.id from crm.sectors s
          left join crm.sectors niche on niche.id = s.parent_id and niche.workspace_id = s.workspace_id
         where s.workspace_id = $1 and ${p} in (s.id, s.parent_id, niche.parent_id))
      or ${alias}.sector_id in (
        select picked.parent_id from crm.sectors picked where picked.workspace_id = $1 and picked.id = ${p}
         union all
        select up.parent_id from crm.sectors picked
          join crm.sectors up on up.workspace_id = picked.workspace_id and up.id = picked.parent_id
         where picked.workspace_id = $1 and picked.id = ${p}))`,
  ];
}

/**
 * The clauses for research projects on `alias`: the studies of the market and the place, and of
 * anything inside them. A study of the whole country is not a study of one governorate, so it is not
 * listed under one.
 */
export function projectScopeClauses(
  scope: { market?: unknown; place?: unknown },
  alias: string,
  add: (value: unknown) => string,
): string[] {
  const clauses = marketClause(scope.market, alias, add);
  const { id, direction } = parsePlace(scope.place);
  if (!id) return clauses;
  const place = add(id);
  // A region is at most three deep: the area, its city, its governorate.
  const chain = (test: string) => `exists (
    select 1 from crm.regions r
      left join crm.regions up on up.workspace_id = r.workspace_id and up.id = r.parent_id
      left join crm.regions top on top.workspace_id = r.workspace_id and top.id = up.parent_id
     where r.workspace_id = $1 and r.id = ${alias}.region_id and ${test})`;
  if (direction) {
    const side = add(direction);
    clauses.push(
      `(${alias}.country_id = ${place}
        and (${alias}.direction = ${side} or ${chain(`${side} in (r.direction, up.direction, top.direction)`)}))`,
    );
  } else {
    clauses.push(`(${alias}.country_id = ${place} or ${chain(`${place} in (r.id, up.id, top.id)`)})`);
  }
  return clauses;
}

/**
 * The clause for competitors on `alias`: those that work inside the place, and those whose recorded
 * presence holds it, so a competitor that covers the whole country is listed under each governorate.
 * One with no recorded presence is listed under its own country and nowhere narrower.
 *
 * The market is read through the markets a competitor works in (0063, BR-71): one filed at the
 * market or under it, or at a business or niche that holds it, is in it. A competitor with no market
 * recorded is listed under every market, because nothing says it is not there.
 */
export function competitorScopeClauses(
  scope: { place?: unknown; market?: unknown },
  alias: string,
  add: (value: unknown) => string,
): string[] {
  const clauses = competitorMarketClause(scope.market, alias, add);
  const { id, direction } = parsePlace(scope.place);
  if (!id) return clauses;
  const place = add(id);
  const country = 'coalesce(m.country_id, spot.country_id)';
  // The narrowest region of a presence. Without one, the presence is the whole country.
  const region = 'coalesce(m.area_id, m.city_id, m.governorate_id)';
  const covers = direction
    ? `${country} = ${place} and (${region} is null
         or ${add(direction)} in (spot.direction, up.direction, top.direction))`
    : `(${place} in (${country}, spot.id, up.id, top.id)
         or (${region} is null and ${country} = picked.country_id)
         or ${region} in (picked_up.id, picked_top.id))`;
  clauses.push(
    `(exists (
        select 1 from crm.competitor_market_presence m
          left join crm.regions spot on spot.workspace_id = $1 and spot.id = ${region}
          left join crm.regions up on up.workspace_id = $1 and up.id = spot.parent_id
          left join crm.regions top on top.workspace_id = $1 and top.id = up.parent_id
          left join crm.regions picked on picked.workspace_id = $1 and picked.id = ${place}
          left join crm.regions picked_up on picked_up.workspace_id = $1 and picked_up.id = picked.parent_id
          left join crm.regions picked_top on picked_top.workspace_id = $1 and picked_top.id = picked_up.parent_id
         where m.workspace_id = $1 and m.competitor_id = ${alias}.id and ${covers})
      or (not exists (
            select 1 from crm.competitor_market_presence m
             where m.workspace_id = $1 and m.competitor_id = ${alias}.id)
          and exists (
            select 1 from crm.countries c
             where c.workspace_id = $1 and c.id = ${place} and upper(c.code) = upper(${alias}.country_code)
               and ${direction ? 'false' : 'true'})))`,
  );
  return clauses;
}

/** The competitors on `alias` that work in the market, or that have no market recorded (BR-71). */
function competitorMarketClause(value: unknown, alias: string, add: (value: unknown) => string): string[] {
  const market = identifier(value);
  if (!market) return [];
  const p = add(market);
  return [
    `(not exists (
        select 1 from crm.competitor_markets cm where cm.workspace_id = $1 and cm.competitor_id = ${alias}.id)
      or exists (
        select 1 from crm.competitor_markets cm
          join crm.sectors s on s.workspace_id = cm.workspace_id and s.id = cm.sector_id
          left join crm.sectors niche on niche.workspace_id = s.workspace_id and niche.id = s.parent_id
          left join crm.sectors picked on picked.workspace_id = $1 and picked.id = ${p}
          left join crm.sectors picked_up on picked_up.workspace_id = $1 and picked_up.id = picked.parent_id
         where cm.workspace_id = $1 and cm.competitor_id = ${alias}.id
           and (${p} in (s.id, s.parent_id, niche.parent_id) or s.id in (picked.parent_id, picked_up.parent_id))))`,
  ];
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
  const clauses = marketClause(scope.market, alias, add);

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
