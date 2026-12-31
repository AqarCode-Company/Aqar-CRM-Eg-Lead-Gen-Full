import { validateWritableLocation } from '@aqar/shared-utils';
import { inferLocationHierarchy } from '../crm/location';
import type { Region } from '../crm/types';

export function inferWritableImportLocation(
  input: Parameters<typeof inferLocationHierarchy>[0],
  regions: Region[],
  qualify: (id: string) => string,
) {
  return validateWritableLocation(inferLocationHierarchy(input, regions, qualify), input, regions);
}
