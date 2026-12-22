/**
 * CRM & Sales - application 05.
 *
 * The dashboard is served here on the shared platform runtime; the legacy Vite
 * route keeps serving until cutover. The gate owns the session and reference
 * data, and the view keeps its own reads on the typed API client.
 */
export { DashboardGate as default } from '../DashboardGate';
