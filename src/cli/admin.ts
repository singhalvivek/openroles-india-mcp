/**
 * The maintainer's controls for the public site, run from the maintainer's own PC with the owner login and the
 * Upstash credentials in the git-ignored .env (docs/PUBLIC-SITE.md, Flow 4).
 *
 *   npm run admin -- status
 *   npm run admin -- maintenance on "Back at 18:00 IST"      npm run admin -- maintenance off
 *   npm run admin -- limits                                   npm run admin -- limits set mcp.perMinute 10
 *   npm run admin -- block <caller-key> "reason"              npm run admin -- unblock <caller-key>
 *   npm run admin -- refresh-now                              npm run admin -- cache clear
 *
 * Settings changes reach the public servers within a minute (each reads them once a minute).
 * Nothing here prints a connection string or a token.
 */
import { spawnSync } from "node:child_process";
import { DATABASE, REPO_URL } from "../config.ts";
import { isPostgresUrl } from "../db.ts";
import { INDEX_VERSION, openKv, REFRESH_LOCK, today, upstashEnv } from "../kv.ts";
import { USAGE_NAMES } from "../public.ts";
import { DEFAULT_SETTINGS, readSettings, writeSetting, type Limits, type Settings } from "../settings.ts";
import { Store } from "../store.ts";

const USAGE = `npm run admin -- <command>
  status                          index, settings, today's calls, top cities and roles
  maintenance on [notice]         public endpoints answer 503 with the notice
  maintenance off
  limits                          the rate limits per caller
  limits set <channel.field> <n>  e.g. limits set mcp.perMinute 10 (channels: mcp, setup, web)
  block <caller-key> [reason]     refuse a caller (403); keys are 16 hex characters
  unblock <caller-key>
  refresh-now                     start the GitHub refresh workflow (needs the gh CLI, signed in)
  cache clear                     retire every cached answer (bumps index:version)`;

const [cmd, sub, ...args] = process.argv.slice(2);
const say = (s = "") => console.log(s);
const n = (v: number) => v.toLocaleString("en-IN");
const fail = (m: string): never => {
  console.error(m);
  process.exit(1);
};

const limitsText = (l: Limits) =>
  `MCP tool calls ${l.mcp.perMinute} a minute, ${l.mcp.perDay} a day · MCP set-up ${l.setup.perMinute} a minute · website search ${l.web.perMinute} a minute, ${l.web.perDay} a day`;

/** Runs fn on the index with the owner login; the schema is brought up to date first, as by a refresh. */
async function withStore<T>(fn: (store: Store) => Promise<T>): Promise<T> {
  const store = await Store.open(DATABASE);
  try {
    return await fn(store);
  } finally {
    await store.close();
  }
}

async function status() {
  await withStore(async (store) => {
    const s = await store.status();
    const settings = await readSettings(store.db);
    say(`Index (${isPostgresUrl(DATABASE) ? "Postgres server" : "PGlite, local"})`);
    say(`  open jobs         ${n(s.open_jobs)} at ${n(s.companies_hiring)} companies hiring (${n(s.companies)} listed)`);
    say(`  posted in 7 days  ${n(s.posted_last_7_days)}`);
    say(`  boards failing    ${n(s.boards_failing)}`);
    say(`  last refresh      ${s.last_refresh ?? "never"}`);
    say("Public site settings");
    say(`  maintenance       ${settings.maintenance.on ? `ON: "${settings.maintenance.notice}"` : "off"}`);
    say(`  limits            ${limitsText(settings.limits)}`);
    const blocked = Object.entries(settings.blocked);
    say(`  blocked callers   ${blocked.length}${blocked.length ? `: ${blocked.map(([k, r]) => `${k} (${r})`).join(", ")}` : ""}`);
  });
  if (!upstashEnv()) return say("Redis: no Upstash credentials (UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN), so no usage counts here");
  const kv = openKv();
  const day = today();
  say("Redis (Upstash)");
  say(`  index version     ${(await kv.get(INDEX_VERSION)) ?? "not set"}`);
  const lock = await kv.get(REFRESH_LOCK);
  say(`  refresh lock      ${lock ? `held since ${lock.split(" ")[0]}` : "free"}`);
  say(`  today (${day}, India time)`);
  const counts = await Promise.all(USAGE_NAMES.map(async (u) => [u, Number((await kv.get(`usage:${day}:${u}`)) ?? 0)] as const));
  for (const [u, c] of counts) say(`    ${u.padEnd(18)}${n(c)}`);
  say(`    ${"callers limited".padEnd(18)}${n(Number((await kv.get(`usage:${day}:limited_callers`)) ?? 0))}`);
  const top = async (what: string) => (await kv.ztop(`top:${day}:${what}`, 10)).map((t) => `${t.member} ${n(t.score)}`).join(" · ") || "none yet";
  say(`  top cities        ${await top("cities")}`);
  say(`  top roles         ${await top("roles")}`);
}

/** Reads the settings, changes them with fn, writes back the key named, and prints what it now is. */
async function change<K extends keyof Settings>(key: K, fn: (current: Settings[K]) => Settings[K], show: (v: Settings[K]) => string) {
  await withStore(async (store) => {
    const next = fn((await readSettings(store.db))[key]);
    await writeSetting(store.db, key, next);
    say(`${show(next)}\n(the public servers pick this up within a minute)`);
  });
}

const callerArg = (k: string | undefined) => (k && /^[0-9a-f]{16}$/.test(k) ? k : fail("a caller key is 16 hex characters: Upstash's data browser shows them in the rl:… and limited:… keys, and a blocked caller sees its own in the 403"));

/** limits set mcp.perMinute 10: the new limits, or a message saying what is wrong. */
function setLimit(l: Limits, path = "", value = ""): Limits {
  const [channel, field] = path.split(".") as [keyof Limits, string];
  const known = Object.entries(DEFAULT_SETTINGS.limits).flatMap(([c, w]) => Object.keys(w).map((f) => `${c}.${f}`));
  if (!known.includes(path)) fail(`no such limit: ${path || "(none)"}. Limits: ${known.join(", ")}`);
  const v = Number(value);
  if (!value || !Number.isInteger(v) || v < 0) fail(`a limit is a whole number, 0 or more (0 refuses every call on that channel): ${value || "(none)"}`);
  return { ...l, [channel]: { ...l[channel], [field]: v } };
}

if (cmd === "status") {
  await status();
} else if (cmd === "maintenance" && sub === "on") {
  const notice = args.join(" ").trim();
  await change("maintenance", () => ({ on: true, notice }), () => `maintenance ON${notice ? `: "${notice}"` : " (no notice: callers see a standard message)"}`);
} else if (cmd === "maintenance" && sub === "off") {
  await change("maintenance", (m) => ({ ...m, on: false }), () => "maintenance off");
} else if (cmd === "limits" && !sub) {
  await withStore(async (store) => say(limitsText((await readSettings(store.db)).limits)));
} else if (cmd === "limits" && sub === "set") {
  await change("limits", (l) => setLimit(l, args[0], args[1]), limitsText);
} else if (cmd === "block") {
  const key = callerArg(sub);
  const reason = args.join(" ").trim() || "blocked";
  await change("blocked", (b) => ({ ...b, [key]: reason }), (b) => `blocked ${key} (${reason}); ${Object.keys(b).length} blocked in all`);
} else if (cmd === "unblock") {
  const key = callerArg(sub);
  await change("blocked", (b) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== key)), (b) => `unblocked ${key}; ${Object.keys(b).length} blocked in all`);
} else if (cmd === "refresh-now") {
  // force: run even if a refresh started within the hour (the scheduled triggers skip then).
  const r = spawnSync("gh", ["workflow", "run", "refresh.yml", "--repo", REPO_URL, "-f", "force=true"], { stdio: "inherit" });
  if (r.error || r.status !== 0) fail(`gh workflow run failed${r.error ? ` (${r.error.message}: is the GitHub CLI installed and signed in?)` : ""}`);
  say("refresh started on GitHub Actions: watch it with `gh run list --workflow refresh.yml`");
} else if (cmd === "cache" && sub === "clear") {
  if (!upstashEnv()) fail("no Upstash credentials in the environment or .env: there is no shared cache to clear");
  const v = new Date().toISOString();
  await openKv().set(INDEX_VERSION, v);
  say(`index version is now ${v}: every cached answer is retired (the public servers notice within a minute)`);
} else {
  say(USAGE);
  if (cmd && cmd !== "help") process.exit(1);
}
