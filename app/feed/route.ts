/**
 * A search as an RSS feed (src/feed.ts): GET /feed with /api/search's parameters
 * (q, role, city, years, skills, level, type, company, remote, walk_in), the newest jobs first.
 * Shared from the CDN for 30 minutes, so feed readers asking often cost the index little.
 */
import { handleFeed, publicDeps } from "../../src/public.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  try {
    return await handleFeed(req, await publicDeps());
  } catch (e) {
    console.error(`[openroles web] /feed: ${e instanceof Error ? e.message : String(e)}`);
    return new Response("The feed cannot reach its job index just now. Try again in a few minutes.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "120" },
    });
  }
}
