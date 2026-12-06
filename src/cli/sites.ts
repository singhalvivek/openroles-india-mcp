/**
 * One pass of the career-site reader over every site in data/sites.json.
 *   npm run sites [-- --only careers.example.com] [-- --max-pages 50] [-- --force]
 * Does nothing when the last pass started under an hour ago, unless --force (two triggers, one pass).
 * Site reads go one request a second per site, 20 sites at a time. With UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN set it takes the lock lock:sites and bumps the index version in Redis.
 */
import { DATABASE, SITES_PATH, USER_AGENT } from "../config.ts";
import { FetchHttp } from "../http.ts";
import { openKv, upstashEnv } from "../kv.ts";
import { loadSites, refreshSites } from "../sites/refresh.ts";
import { Store } from "../store.ts";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = arg("--only");
const maxPages = arg("--max-pages") ? Number(arg("--max-pages")) : undefined;
const force = args.includes("--force");
const log = (m: string) => process.stderr.write(`sites: ${m}\n`);

const sites = loadSites(SITES_PATH).filter((s) => !only || s.host === only.toLowerCase());
if (!sites.length) {
  log(only ? `${only} is not in ${SITES_PATH}` : `no sites in ${SITES_PATH}: nothing to read`);
} else {
  const store = await Store.open(DATABASE);
  if (!upstashEnv()) log("no Upstash credentials: no lock, and the public site's index version is not bumped");
  // One request a second to each site, and the honest user agent: the product token is what robots.txt groups name.
  const http = new FetchHttp({ perHost: 1, gapMs: 1000, userAgent: USER_AGENT });
  const stats = await refreshSites(store, sites, http, {
    log,
    kv: openKv(),
    maxPages,
    agent: USER_AGENT.split("/")[0],
    minGapMinutes: force || only ? 0 : 60,
  });
  console.log(JSON.stringify({ ...stats, failed: stats.failed.slice(0, 20), failed_count: stats.failed.length }, null, 2));
  await store.close();
}
