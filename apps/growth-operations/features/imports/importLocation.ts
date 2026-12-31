import { inferLocationHierarchy } from '../crm/location';
import type { Region } from '../crm/types';

/**
 * Keyword inference can return a seed ID that this workspace no longer has.
 * Only persist active, country-scoped rows with a consistent hierarchy.
 * Keep the original text label when a more specific row cannot be resolved.
 */
export function inferWritableImportLocation(
  input: Parameters<typeof inferLocationHierarchy>[0],
  regions: Region[],
  qualify: (id: string) => string,
) {
  const inferred = inferLocationHierarchy(input, regions, qualify);
  const find = (id: string | null | undefined, level: Region['level']) =>
    regions.find((r) => r.id === id && r.level === level && r.isActive && r.countryId === input.countryId);
  const governorate = find(inferred.governorateId, 'governorate') ??
    find(input.governorateId, 'governorate');
  const candidateCity = find(inferred.cityId, 'city');
  const city = governorate && candidateCity?.parentId === governorate.id ? candidateCity : undefined;
  const candidateArea = find(inferred.areaId, 'area');
  const area = governorate && candidateArea &&
    (candidateArea.parentId === governorate.id || (city && candidateArea.parentId === city.id))
    ? candidateArea : undefined;
  return {
    governorateId: governorate?.id ?? null,
    cityId: city?.id ?? null,
    areaId: area?.id ?? null,
  };
}
