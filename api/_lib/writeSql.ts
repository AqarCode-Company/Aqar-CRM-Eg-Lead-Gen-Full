/**
 * The parent an area row must have, given the city and governorate the write selects.
 *
 * Two shapes are supported, because both are in the database: `area -> city -> governorate`, which
 * the code seed writes, and `area -> governorate`, which the workspaces that predate those city
 * rows hold. Returns null when the write selects no parent the area could hang off.
 */
export function expectedAreaParent(
  cityId: string | null,
  governorateId: string | null,
): string | null {
  if (cityId != null) return cityId;
  if (governorateId != null) return governorateId;
  return null;
}
