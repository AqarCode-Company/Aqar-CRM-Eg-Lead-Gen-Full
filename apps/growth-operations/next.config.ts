import type { NextConfig } from 'next';
import { assetPrefixFor } from '../../packages/ui/src/shell/apps';

/**
 * The browser harness (`e2e/next`) runs this app on its own port and the platform API on another.
 * The shared API client calls `/api/db` on the app's own origin, so the harness sets
 * `NEXT_E2E_API_ORIGIN` and this rewrite forwards those calls to the Express API: same-origin, no
 * CORS, and the client is untouched. The variable is unset in every build and every deployment, so
 * nothing about production changes.
 */
const harnessApiOrigin = process.env.NEXT_E2E_API_ORIGIN;

/**
 * What every response tells the browser.
 *
 * `SAMEORIGIN` and `frame-ancestors` stop another site from framing a signed-in screen and borrowing
 * the reader's clicks. A `Cross-Origin-Opener-Policy` is left out on purpose: Google sign-in opens a
 * popup and has to be able to talk back to this window.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Served through the product's one address, where another build already owns /_next.
  assetPrefix: assetPrefixFor('growth-operations'),

  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },

  async rewrites() {
    if (!harnessApiOrigin) return [];
    return [{ source: '/api/:path*', destination: `${harnessApiOrigin}/api/:path*` }];
  },

  // The dev server's floating indicator is chrome a screenshot baseline would capture.
  devIndicators: harnessApiOrigin ? false : undefined,
};

export default nextConfig;
