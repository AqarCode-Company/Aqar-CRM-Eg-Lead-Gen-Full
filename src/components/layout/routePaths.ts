import type { NavRoute } from './AppShell';

/**
 * The URL is the address of a screen, so a link, a reload and the back button all land
 * where they say. Routes are read once on mount and pushed on every navigation.
 */
export const ROUTE_PATHS: Record<NavRoute, string> = {
  dashboard: '/',
  prospects: '/prospects',
  ideas: '/ideas',
  companies: '/companies',
  contacts: '/contacts',
  opportunities: '/opportunities',
  activities: '/activities',
  'follow-ups': '/follow-ups',
  imports: '/imports',
  competitors: '/competitors',
  assistant: '/assistant',
  campaigns: '/campaigns',
  jobs: '/jobs',
  social: '/social',
  websites: '/websites',
  channels: '/channels',
  matching: '/matching',
  reports: '/reports',
  settings: '/settings',
  style: '/style',
};
