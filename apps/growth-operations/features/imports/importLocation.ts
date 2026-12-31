import { validateWritableLocation } from '@aqar/shared-utils';
import { inferLocationHierarchy } from '../crm/location';
import type { Region } from '../crm/types';

export function inferWritableImportLocation(
  input: Parameters<typeof inferLocationHierarchy>[0],
  regions: Region[],
  ownerId: string,
  qualify: (id: string) => string,
) {
  const inferred = inferLocationHierarchy(input, regions, qualify);
  return validateWritableLocation(inferred, input, regions, ownerId);
}
