/**
 * The public MCP endpoint (docs/PUBLIC-SITE.md, flow 2): stateless Streamable HTTP, JSON-RPC over
 * POST only. Limits, caching and the public tools live in src/public.ts.
 */
import { handleMcp, publicDeps } from "../../src/public.ts";
import { noStore, unavailable } from "../../lib/respond.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  try {
    return noStore(await handleMcp(req, await publicDeps()));
  } catch (e) {
    console.error(`[openroles web] /mcp: ${e instanceof Error ? e.message : String(e)}`);
    return unavailable({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32603, message: "The server cannot reach its job index just now. Try again in a minute." },
    });
  }
}

/** No server-sent event stream and no sessions to end: this server is stateless. */
function methodNotAllowed(): Response {
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed. This MCP server is stateless: send JSON-RPC messages with POST." } },
    { status: 405, headers: { allow: "POST", "cache-control": "no-store" } },
  );
}

export function GET(): Response {
  return methodNotAllowed();
}

export function DELETE(): Response {
  return methodNotAllowed();
}
