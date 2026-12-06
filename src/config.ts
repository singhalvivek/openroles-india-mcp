import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { isPostgresUrl } from "./db.ts";

export const VERSION = "0.2.2";
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = resolve(ROOT, "data");

/**
 * Settings from a git-ignored `.env` in the repo (DATABASE_URL and the like; see `.env.example`).
 * A variable already set in the environment wins, even an empty one. Never read under the test
 * runner, so no test can reach a real database.
 */
export function loadEnvFile(path: string, env: Record<string, string | undefined> = process.env) {
  if (!existsSync(path)) return;
  for (const [k, v] of Object.entries(parseEnv(readFileSync(path, "utf8")))) env[k] ??= v;
}
/** Under `node --test`: in a test file's own process (NODE_TEST_CONTEXT) or in the runner's. */
export const underTest = !!process.env.NODE_TEST_CONTEXT || process.execArgv.includes("--test");
if (!underTest) loadEnvFile(resolve(ROOT, ".env"));
/**
 * Where the index lives: a Postgres server when DATABASE_URL is set (the local PostgreSQL while
 * building, Supabase in production), else PGlite, the same Postgres running inside Node, keeping its
 * data in PGLITE_DIR (default data/pgdata). The hosted mode serves the public, so it needs a real
 * server: it takes DATABASE_URL only and refuses to start without one.
 */
export function databaseFor(opts: { hosted: boolean; db?: string; env?: Record<string, string | undefined> }): string {
  const env = opts.env ?? process.env;
  if (opts.hosted) {
    if (opts.db) throw new Error("the hosted mode (--http) takes its database from DATABASE_URL only, not --db");
    if (!env.DATABASE_URL) throw new Error("the hosted mode (--http) needs DATABASE_URL, a Postgres server such as Supabase; PGlite is for tests and local runs");
    if (!isPostgresUrl(env.DATABASE_URL)) throw new Error("DATABASE_URL must be a postgres:// or postgresql:// URL");
    return env.DATABASE_URL;
  }
  return opts.db || env.DATABASE_URL || env.PGLITE_DIR || resolve(DATA, "pgdata");
}
/** The index for the command-line tools (refresh, coverage). Rebuilt by `npm run refresh`. Not committed. */
export const DATABASE = databaseFor({ hosted: false });
/** The company list: which board each employer uses. Committed; grown by `npm run discover`. */
export const COMPANIES_PATH = process.env.COMPANIES_FILE || resolve(DATA, "companies.json");
/** The career sites read by `npm run sites`: host, name, sitemaps and the pattern of their job pages. Committed. */
export const SITES_PATH = process.env.SITES_FILE || resolve(DATA, "sites.json");
export const SEED_PATH = resolve(DATA, "seed.json");
/** More seed names and boards kept out of the repo (git-ignored), merged in when present. */
export const SEED_LOCAL_PATH = resolve(DATA, "seed.local.json");
/** The public repo: sent with every request to employers' boards, so they know who reads and where to write. */
export const REPO_URL = "https://github.com/singhalvivek/openroles-india-mcp";
export const USER_AGENT = process.env.USER_AGENT || `openroles-india-mcp/${VERSION} (+${REPO_URL})`;
