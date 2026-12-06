/**
 * Reads every board in data/companies.json into the index.   npm run refresh [-- --only greenhouse] [-- --force]
 * Does nothing when the last refresh started under an hour ago, unless --force (two triggers, one refresh).
 * With UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN set it takes the refresh lock and bumps
 * the index version in Redis; without them both stay in this process's memory, which is to say skipped.
 */
import { COMPANIES_PATH, DATABASE, USER_AGENT } from "../config.ts";
import { FetchHttp } from "../http.ts";
import { openKv, upstashEnv } from "../kv.ts";
import { loadCompanies, refresh } from "../refresh.ts";
import { Store } from "../store.ts";

const args = process.argv.slice(2);
const i = args.indexOf("--only");
const only = i >= 0 ? args[i + 1] : undefined;
const force = args.includes("--force");
const log = (m: string) => process.stderr.write(`refresh: ${m}\n`);

const store = await Store.open(DATABASE);
const boards = loadCompanies(COMPANIES_PATH).filter((b) => !only || b.ats === only);
if (!upstashEnv()) log("no Upstash credentials: no refresh lock, and the public site's index version is not bumped");
const stats = await refresh(store, boards, new FetchHttp({ userAgent: USER_AGENT }), { log, kv: openKv(), minGapMinutes: force || only ? 0 : 60 });
console.log(JSON.stringify({ ...stats, failed: stats.failed.slice(0, 20), failed_count: stats.failed.length }, null, 2));
await store.close();
