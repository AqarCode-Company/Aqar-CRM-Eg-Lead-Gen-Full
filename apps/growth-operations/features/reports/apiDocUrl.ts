/**
 * Where the API's OpenAPI document is served for this deployment.
 *
 * The reports tab used to fetch `/api/v1/openapi.json` relative to the page. With the API on
 * another origin (`NEXT_PUBLIC_API_BASE_URL` absolute) that path belongs to the Next host, which
 * has no such route: the request 404s, `.catch` turns it into null, and the panel reports the
 * document as unavailable. The document follows the configured API origin, and stays relative
 * when the API is served from the same origin as the page.
 */
export const OPENAPI_DOCUMENT_PATH = '/api/v1/openapi.json';

export function openApiDocumentUrl(baseUrl: string | undefined | null): string {
  const raw = (baseUrl ?? '').trim();
  if (!raw) return OPENAPI_DOCUMENT_PATH;
  if (!/^https?:\/\//i.test(raw)) return OPENAPI_DOCUMENT_PATH;
  try {
    const { origin } = new URL(raw);
    return `${origin}${OPENAPI_DOCUMENT_PATH}`;
  } catch {
    return OPENAPI_DOCUMENT_PATH;
  }
}
