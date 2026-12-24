import type { NextConfig } from 'next';

/**
 * The browser harness (`e2e/next`) runs this app on its own port and the platform API on another.
 * The shared API client calls `/api/db` on the app's own origin, so the harness sets
 * `NEXT_E2E_API_ORIGIN` and this rewrite forwards those calls to the Express API: same-origin, no
 * CORS, and the client is untouched. The variable is unset in every build and every deployment, so
 * nothing about production changes.
 */
const harnessApiOrigin = process.env.NEXT_E2E_API_ORIGIN;

const nextConfig: NextConfig = {
  reactStrictMode: true,

  async rewrites() {
    if (!harnessApiOrigin) return [];
    return [{ source: '/api/:path*', destination: `${harnessApiOrigin}/api/:path*` }];
  },

  // The dev server's floating indicator is chrome a screenshot baseline would capture.
  devIndicators: harnessApiOrigin ? false : undefined,
};

export default nextConfig;
