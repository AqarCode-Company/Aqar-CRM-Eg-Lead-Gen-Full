import { appHealthResponse } from '@aqar/shared-utils';

/** Read on every request, so the answer is this deployment's and never a cached page. */
export const dynamic = 'force-dynamic';

export function GET() {
  return appHealthResponse('growth-operations', process.env.NEXT_PUBLIC_API_BASE_URL, process.env.VERCEL_GIT_COMMIT_SHA, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
}
