import { type NextRequest } from 'next/server';
import { createRouteHandler } from 'uploadthing/next';
import { RATE_RULES, enforceRateLimit } from '~/server/security/rate-limit';
import { requestMeta } from '~/server/security/request-meta';

import { ourFileRouter } from './core';

// Export routes for Next App Router
const handlers = createRouteHandler({
  router: ourFileRouter,

  // Apply an (optional) custom config:
  // config: { ... },
});

export const GET = handlers.GET;

/** Unggahan dibatasi lajunya per IP; penolakan tercatat sebagai `rate_limited`. */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(
    RATE_RULES.upload,
    requestMeta(req.headers),
  );
  if (limited) return limited;
  return handlers.POST(req);
}
