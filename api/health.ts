import type { IncomingMessage, ServerResponse } from 'http';

/**
 * Health probe. It reports the failure instead of letting the platform return a blank
 * 500, so a broken import or a missing runtime shows up as a readable message.
 */
export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const mod = await import('./_lib/apiHandlers');
    res.statusCode = 200;
    res.end(JSON.stringify({ ...mod.HEALTH_BODY, runtime: process.version }));
  } catch (err) {
    res.statusCode = 500;
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? (err.stack ?? '').split('\n').slice(0, 6) : [],
        runtime: process.version,
      }),
    );
  }
}
