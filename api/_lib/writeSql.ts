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

/**
 * One assignment in a generic `update`, as SQL.
 *
 * `last_contact_at` only ever moves forward. Two concurrent activity writes can each read the same
 * stored date before either commits, so the comparison has to happen where the row is locked - in
 * the statement that writes it - rather than in the client that read it.
 */
export function setAssignmentSql(table: string, column: string, paramIndex: number): string {
  if (table === 'companies' && column === 'last_contact_at') {
    return `last_contact_at = greatest(coalesce(last_contact_at, $${paramIndex}), $${paramIndex})`;
  }
  return `${column} = $${paramIndex}`;
}
