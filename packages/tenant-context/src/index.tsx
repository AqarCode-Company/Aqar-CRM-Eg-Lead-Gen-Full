/**
 * The active workspace (tenant).
 *
 * Presentation context only: this package carries a Workspace value supplied by its host. It
 * does not authenticate or authorize that value. The host must populate it from server-verified
 * identity; the API remains authoritative and must reject client-supplied workspace IDs. Until the
 * App Router auth/tenant flow and its tests exist, do not treat this context as a security boundary.
 */
import { createContext, useContext, type ReactNode } from 'react';

export interface Workspace {
  id: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  locale: 'ar' | 'en';
  timezone: string;
  pageSize: number;
  seededVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}

const TenantContext = createContext<Workspace | null>(null);

export function TenantProvider({ workspace, children }: { workspace: Workspace | null; children: ReactNode }) {
  return <TenantContext.Provider value={workspace}>{children}</TenantContext.Provider>;
}

/** The active workspace. Throws outside the provider, where a tenant-dependent screen is a bug. */
export function useTenant(): Workspace {
  const workspace = useContext(TenantContext);
  if (!workspace) throw new Error('useTenant must be used within TenantProvider');
  return workspace;
}

/** The active workspace, or null for a surface that can render without one (a public page). */
export function useOptionalTenant(): Workspace | null {
  return useContext(TenantContext);
}
