/**
 * The active workspace (tenant).
 *
 * The workspace id is the authenticated server identity; a client-supplied workspace is never
 * authoritative. This package only carries the value the server bootstrap returned, so any screen
 * can read the tenant without prop-drilling it, and a future membership model can extend the shape
 * in one place.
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

export function TenantProvider({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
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
