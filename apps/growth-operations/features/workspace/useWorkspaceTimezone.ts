'use client';
import { useOptionalTenant } from '@aqar/tenant-context';

/**
 * The one fallback timezone, named.
 *
 * A surface that formats a date needs a zone before it can render, and a route that mounts before
 * the workspace is known has none. The old code answered that by writing 'Africa/Cairo' into every
 * gate, which is indistinguishable from a decision the workspace actually made. It is named here
 * so a reader can tell a fallback from a setting, and so there is exactly one of them.
 */
export const FALLBACK_TIMEZONE = 'Africa/Cairo';

/**
 * The active workspace's timezone, or the named fallback when no workspace is present.
 *
 * The value comes from `@aqar/tenant-context`, which carries the workspace the host supplies. An
 * application that mounts no provider gets the fallback.
 */
export function useWorkspaceTimezone(): string {
  const workspace = useOptionalTenant();
  const timezone = workspace?.timezone?.trim();
  return timezone ? timezone : FALLBACK_TIMEZONE;
}
