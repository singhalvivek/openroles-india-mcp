import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildServer, type Deps } from "./server.ts";

const MAX_BODY = 1 << 20;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("request body over 1 MB"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined);
      } catch {
        reject(new Error("request body is not JSON"));
      }
    });
    req.on("error", reject);
  });
}

function keyMatches(header: string | undefined, key: string): boolean {
  const given = Buffer.from(header?.replace(/^Bearer\s+/i, "") ?? "");
  const want = Buffer.from(key);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * Streamable HTTP, stateless: each POST to /mcp gets its own server and transport, so any number
 * of clients can call at once and nothing is held between calls. GET /health is the index status.
 * With an API key set, /mcp requires `Authorization: Bearer <key>`.
 */
export function serveHttp(deps: Deps, opts: { port: number; host: string; apiKey?: string }): Server {
  const http = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (path === "/health") return json(200, await deps.store.status());
    if (path !== "/mcp") return json(404, { error: "not found: the MCP endpoint is /mcp" });
    if (opts.apiKey && !keyMatches(req.headers.authorization, opts.apiKey)) return json(401, { error: "missing or wrong API key" });
    if (req.method !== "POST") {
      res.writeHead(405, { allow: "POST" });
      return res.end();
    }
    try {
      const body = await readJson(req);
      const server = buildServer(deps);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) json(500, { jsonrpc: "2.0", error: { code: -32603, message: (e as Error).message }, id: null });
    }
  });
  http.listen(opts.port, opts.host);
  return http;
}
