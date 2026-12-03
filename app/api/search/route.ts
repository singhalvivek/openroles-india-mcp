/**
 * The website's search (docs/PUBLIC-SITE.md, flow 3):
 * GET /api/search?q=&role=&city=&years=&skills=&remote=&type=&level=&view=
 * Answers the SearchResult JSON of src/search.ts, summaries only, with its own rate limit.
 */
import { handleSearch, publicDeps } from "../../../src/public.ts";
import { noStore, unavailable } from "../../../lib/respond.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  try {
    return noStore(await handleSearch(req, await publicDeps()));
  } catch (e) {
    console.error(`[openroles web] /api/search: ${e instanceof Error ? e.message : String(e)}`);
    return unavailable({ error: "unavailable", message: "The search cannot reach its job index just now. Try again in a minute." });
  }
}
