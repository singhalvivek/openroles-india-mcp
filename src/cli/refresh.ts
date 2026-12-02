/** Reads every board in data/companies.json into the index.   npm run refresh [-- --only greenhouse] */
import { COMPANIES_PATH, DATABASE, USER_AGENT } from "../config.ts";
import { FetchHttp } from "../http.ts";
import { loadCompanies, refresh } from "../refresh.ts";
import { Store } from "../store.ts";

const args = process.argv.slice(2);
const i = args.indexOf("--only");
const only = i >= 0 ? args[i + 1] : undefined;

const store = await Store.open(DATABASE);
const boards = loadCompanies(COMPANIES_PATH).filter((b) => !only || b.ats === only);
const stats = await refresh(store, boards, new FetchHttp({ userAgent: USER_AGENT }), { log: (m) => process.stderr.write(`refresh: ${m}\n`) });
console.log(JSON.stringify({ ...stats, failed: stats.failed.slice(0, 20), failed_count: stats.failed.length }, null, 2));
await store.close();
