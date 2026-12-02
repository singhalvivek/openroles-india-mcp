/**
 * The MCP server. Stdio by default (Claude Code, Claude Desktop, Cursor); --http for a hosted
 * Streamable HTTP endpoint at /mcp.
 *
 *   npm start
 *   npm run start:http -- --port 8080 --refresh-every 6
 *
 * Options: --db <Postgres URL or PGlite folder> (or DATABASE_URL; stdio only), --port <n> (or PORT),
 * --host <addr> (or HOST, default 127.0.0.1), --refresh-every <hours> (or REFRESH_EVERY_HOURS; 0 = never),
 * API_KEY to require a bearer key. The hosted mode (--http) needs DATABASE_URL, a Postgres server, and
 * refuses to start without it.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { COMPANIES_PATH, databaseFor, USER_AGENT } from "./config.ts";
import { FetchHttp } from "./http.ts";
import { serveHttp } from "./http-server.ts";
import { loadCompanies, refresh } from "./refresh.ts";
import { buildServer } from "./server.ts";
import { Store } from "./store.ts";

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : dflt;
};
// Stdio carries the protocol on stdout, so everything else goes to stderr.
const log = (m: string) => process.stderr.write(`openroles-india ${new Date().toISOString().slice(11, 19)} ${m}\n`);

const hosted = args.includes("--http");
let database: string;
try {
  database = databaseFor({ hosted, db: opt("db", "") || undefined });
} catch (e) {
  log(`not started: ${(e as Error).message}`);
  process.exit(1);
}
const store = await Store.open(database);
const http = new FetchHttp({ userAgent: USER_AGENT });

const hours = Number(opt("refresh-every", process.env.REFRESH_EVERY_HOURS ?? "0"));
if (hours > 0) {
  let running = false;
  const tick = async () => {
    const last = await store.lastRun("refresh");
    if (running || (last && Date.now() - Date.parse(last.finished_at) < hours * 3_600_000 * 0.95)) return;
    running = true;
    try {
      const s = await refresh(store, loadCompanies(COMPANIES_PATH), http, { log });
      log(`refresh: ${s.open_jobs} open India jobs on ${s.read}/${s.boards} boards, +${s.added} new, ${s.closed} closed, ${s.failed.length} failed, ${s.seconds} s`);
    } catch (e) {
      log(`refresh failed: ${(e as Error).message}`);
    } finally {
      running = false;
    }
  };
  void tick();
  setInterval(() => void tick(), 10 * 60_000).unref();
}

if (hosted) {
  const port = Number(opt("port", process.env.PORT ?? "8080"));
  const host = opt("host", process.env.HOST ?? "127.0.0.1");
  serveHttp({ store, http }, { port, host, apiKey: process.env.API_KEY || undefined });
  log(`listening on http://${host}:${port}/mcp${process.env.API_KEY ? " (API key required)" : ""}`);
} else {
  await buildServer({ store, http }).connect(new StdioServerTransport());
}
