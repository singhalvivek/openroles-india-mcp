/**
 * Grows data/companies.json from data/seed.json (plus the git-ignored data/seed.local.json when
 * present): every seed board is checked, every seed name is tried on every ATS, and each board with
 * a recent job in India joins the list.
 *
 *   npm run discover
 *   npm run discover -- --recheck            read every listed board again; drop those that no longer qualify
 *   npm run discover -- --name "Razorpay"    one company, printed, nothing written
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { COMPANIES_PATH, SEED_LOCAL_PATH, SEED_PATH, USER_AGENT } from "../config.ts";
import { discover, mergeSeeds, probe, type Seed } from "../discover.ts";
import { FetchHttp } from "../http.ts";
import { loadCompanies } from "../refresh.ts";

const args = process.argv.slice(2);
const http = new FetchHttp({ userAgent: USER_AGENT });
const log = (m: string) => process.stderr.write(`discover: ${m}\n`);

const i = args.indexOf("--name");
if (i >= 0 && args[i + 1]) {
  console.log(JSON.stringify(await probe(args[i + 1]!, http), null, 2));
} else {
  const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Seed;
  const seed = existsSync(SEED_LOCAL_PATH) ? mergeSeeds(read(SEED_PATH), read(SEED_LOCAL_PATH)) : read(SEED_PATH);
  const existing = existsSync(COMPANIES_PATH) ? loadCompanies(COMPANIES_PATH) : [];
  const started = Date.now();
  const r = await discover(seed, existing, http, { log, recheck: args.includes("--recheck") });
  writeFileSync(COMPANIES_PATH, `${JSON.stringify(r.companies, null, 1)}\n`);
  console.log(
    JSON.stringify(
      {
        companies: r.companies.length,
        added: r.added,
        india_jobs: r.companies.reduce((n, c) => n + (c.india_jobs ?? 0), 0),
        by_ats: r.companies.reduce<Record<string, number>>((n, c) => ({ ...n, [c.ats]: (n[c.ats] ?? 0) + 1 }), {}),
        dropped: r.dropped,
        stale: r.stale,
        boards_without_india_jobs: r.no_india.length,
        seconds: Math.round((Date.now() - started) / 1000),
        written: COMPANIES_PATH,
      },
      null,
      2,
    ),
  );
}
