import type { NextConfig } from 'next';
import { zoneRewrites } from './zones';

/**
 * The browser harness (`e2e/next`) runs every app on its own port and the platform API on another.
 * `NEXT_E2E_API_ORIGIN` and `NEXT_E2E_ZONE_ORIGINS` point the rewrites at those ports. Both are unset
 * in every deployment, where the rewrites use the deployed hosts.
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

  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },

  async rewrites() {
    return zoneRewrites({
      production: process.env.NODE_ENV === 'production',
      apiOrigin: harnessApiOrigin,
      overrides: JSON.parse(process.env.NEXT_E2E_ZONE_ORIGINS || '{}'),
    });
  },

  // The dev server's floating indicator is chrome a screenshot baseline would capture.
  devIndicators: harnessApiOrigin ? false : undefined,
};

export default nextConfig;
