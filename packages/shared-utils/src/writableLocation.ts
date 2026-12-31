/** A location inferred from text may reference a seed row absent from this workspace. */
type RegionReference = {
  id: string;
  ownerId: string;
  countryId: string;
  parentId: string | null;
  level: 'governorate' | 'city' | 'area';
  isActive: boolean;
};

type LocationIds = {
  governorateId: string | null;
  cityId: string | null;
  areaId: string | null;
};

/**
 * Keep only location references that belong to the authenticated workspace and form a valid
 * active hierarchy in the selected country. Inference is advisory; missing or invalid descendants
 * are cleared rather than allowing a stale seed ID to reach a company write.
 */
export function validateWritableLocation(
  inferred: LocationIds,
  input: { countryId: string; governorateId?: string | null },
  regions: readonly RegionReference[],
  ownerId: string,
): LocationIds {
  const find = (id: string | null | undefined, level: RegionReference['level']) =>
    regions.find((region) =>
      region.id === id &&
      region.ownerId === ownerId &&
      region.level === level &&
      region.isActive &&
      region.countryId === input.countryId,
    );

  const governorate = find(inferred.governorateId, 'governorate') ??
    find(input.governorateId, 'governorate');
  const candidateCity = find(inferred.cityId, 'city');
  const city = governorate && candidateCity?.parentId === governorate.id ? candidateCity : undefined;
  const candidateArea = find(inferred.areaId, 'area');
  const expectedAreaParentId = city?.id ?? governorate?.id;
  const area = expectedAreaParentId && candidateArea && candidateArea.parentId === expectedAreaParentId
    ? candidateArea
    : undefined;

  return {
    governorateId: governorate?.id ?? null,
    cityId: city?.id ?? null,
    areaId: area?.id ?? null,
  };
}
