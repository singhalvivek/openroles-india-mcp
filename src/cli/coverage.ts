/**
 * What the index covers: companies, jobs by role and city, how fresh.   npm run coverage
 */
import { DATABASE } from "../config.ts";
import { Store } from "../store.ts";

const store = await Store.open(DATABASE);
const s = await store.status();
const ago = (days: number) => new Date(store.now().getTime() - days * 86_400_000).toISOString();
const q = (sql: string, params: unknown[] = []) => store.db.query(sql, params);
const open = "closed_at is null";
const [counts] = await q(
  `select count(*) filter (where tech) as tech, count(*) filter (where coalesce(published_at, first_seen) >= $1::timestamptz) as week,
     count(*) filter (where coalesce(published_at, first_seen) >= $2::timestamptz) as month,
     count(*) filter (where cardinality(roles) = 0) as no_role, count(*) filter (where level is null) as no_level,
     count(*) filter (where exp_min is null) as no_experience
   from jobs where ${open}`,
  [ago(7), ago(30)],
);
const byRole = await q(`select r as role, count(*) as n from jobs, unnest(roles) r where ${open} group by r order by n desc`);
const topCompanies = await q(`select company, count(*) as n from jobs where ${open} group by company order by n desc limit 15`);
const n = (k: string) => Number(counts?.[k] ?? 0);

console.log(
  JSON.stringify(
    {
      last_refresh: s.last_refresh,
      companies_in_list: s.companies,
      companies_hiring_in_india: s.companies_hiring,
      open_india_jobs: s.open_jobs,
      tech_roles: n("tech"),
      posted_last_7_days: n("week"),
      posted_last_30_days: n("month"),
      remote: s.remote_jobs,
      without_role: n("no_role"),
      without_level: n("no_level"),
      without_experience: n("no_experience"),
      by_role: Object.fromEntries(byRole.map((r) => [String(r.role), Number(r.n)])),
      by_ats: s.by_ats,
      top_cities: await store.cityCounts(12),
      top_companies: topCompanies.map((r) => ({ company: String(r.company), open_jobs: Number(r.n) })),
      boards_failing: s.boards_failing,
    },
    null,
    2,
  ),
);
await store.close();
