/** A location inferred from text may reference a seed row absent from this workspace. */
type RegionReference = {
  id: string;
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

export function validateWritableLocation(
  inferred: LocationIds,
  input: { countryId: string; governorateId?: string | null },
  regions: readonly RegionReference[],
): LocationIds {
  const find = (id: string | null | undefined, level: RegionReference['level']) =>
    regions.find((r) => r.id === id && r.level === level && r.isActive && r.countryId === input.countryId);
  const governorate = find(inferred.governorateId, 'governorate') ??
    find(input.governorateId, 'governorate');
  const candidateCity = find(inferred.cityId, 'city');
  const city = governorate && candidateCity?.parentId === governorate.id ? candidateCity : undefined;
  const candidateArea = find(inferred.areaId, 'area');
  const area = governorate && candidateArea &&
    (candidateArea.parentId === governorate.id || (city && candidateArea.parentId === city.id))
    ? candidateArea : undefined;
  return { governorateId: governorate?.id ?? null, cityId: city?.id ?? null, areaId: area?.id ?? null };
}
