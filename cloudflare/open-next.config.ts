import { defineCloudflareConfig } from '@opennextjs/cloudflare';

/** Shared by the seven applications. No page is cached between requests, so there is no cache store. */
export default { ...defineCloudflareConfig(), buildCommand: 'pnpm run build' };
