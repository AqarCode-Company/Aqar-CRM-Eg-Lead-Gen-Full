/**
 * What a deployed application says about itself at `/health`.
 *
 * It answers three questions a deployment check cannot answer from outside: which application this
 * host serves, which commit it was built from, and which API its browser code calls. All three are
 * already public: the last is compiled into the bundle. Nothing here reads the database, so a
 * healthy answer means the application is up, not that its data is.
 */
export interface AppHealth {
  status: 'ok';
  app: string;
  commit: string | null;
  apiBaseUrl: string;
}

export function appHealthResponse(app: string, apiBaseUrl: string | undefined, commit: string | undefined): Response {
  const body: AppHealth = { status: 'ok', app, commit: commit || null, apiBaseUrl: apiBaseUrl || '/api/db' };
  return Response.json(body, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
