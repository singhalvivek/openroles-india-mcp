/**
 * Every page reads the index through this module (server only). Reads go to src/site.ts with the
 * Store from publicDeps(), cached for 2 hours across requests; a failure (no database, the index
 * not reachable, a part not built yet) is logged once and becomes an empty answer, so the site
 * still builds and renders. Failures are never cached: the next request tries again.
 */
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { EMPLOYMENT_TYPES, LEVELS, ROLES, SKILL_NAMES } from "../src/extract.ts";
import { canonicalCity, CITY_NAMES } from "../src/india.ts";
import { handleSearch, publicDeps } from "../src/public.ts";
import type { SearchResult } from "../src/search.ts";
import * as site from "../src/site.ts";
import type { CityCount, CompanyCount, HomeStats, Landing, RoleCount } from "../src/site.ts";
import { REVALIDATE_SECONDS, SITE_URL } from "./env.ts";
import { roleLabel, slugify } from "./format.ts";
import { apiParams, type FilterOptions, type Option, type SearchState } from "./search-state.ts";

const logged = new Set<string>();
function logOnce(what: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  const key = `${what}: ${msg}`;
  if (logged.has(key)) return;
  logged.add(key);
  console.error(`[openroles web] ${key}`);
}

async function attempt<T>(what: string, fallback: T, run: () => Promise<T>): Promise<{ value: T; ok: boolean }> {
  try {
    return { value: await run(), ok: true };
  } catch (e) {
    // Next's own signals (dynamic rendering, redirects, not found) must pass through.
    unstable_rethrow(e);
    logOnce(what, e);
    return { value: fallback, ok: false };
  }
}

const store = async () => {
  // A build without a database (CI) must not start an in-process PGlite in each build worker: its
  // pages are built empty. Vercel builds with DATABASE_URL set, so deployed pages start full.
  if (process.env.NEXT_PHASE === "phase-production-build" && !process.env.DATABASE_URL) throw new Error("no DATABASE_URL during the build");
  return (await publicDeps()).store;
};
const cached = { revalidate: REVALIDATE_SECONDS, tags: ["index"] };

const homeStatsCached = unstable_cache(async () => site.homeStats(await store()), ["site:homeStats"], cached);
const statusStatsCached = unstable_cache(async () => site.homeStats(await store()), ["site:statusStats"], { revalidate: 900, tags: ["index"] });
const citiesCached = unstable_cache(async (limit?: number) => site.cities(await store(), limit), ["site:cities"], cached);
const rolesCached = unstable_cache(async () => site.roles(await store()), ["site:roles"], cached);
const companiesCached = unstable_cache(async (limit?: number) => site.companies(await store(), limit), ["site:companies"], cached);
const landingCached = unstable_cache(
  async (city: string, role: string, company: string) =>
    site.landing(await store(), { ...(city ? { city } : {}), ...(role ? { role } : {}), ...(company ? { company } : {}) }),
  ["site:landing"],
  cached,
);
const sitemapCached = unstable_cache(async () => site.sitemapEntries(await store()), ["site:sitemap"], cached);

export const getHomeStats = async () => (await attempt<HomeStats | null>("homeStats", null, homeStatsCached)).value;
/** The status page's numbers: cached 15 minutes rather than 2 hours. */
export const getStatusStats = async () => (await attempt<HomeStats | null>("homeStats (status)", null, statusStatsCached)).value;
export const getCities = async (limit?: number) => (await attempt<CityCount[]>("cities", [], () => citiesCached(limit))).value;
export const getRoles = async () => (await attempt<RoleCount[]>("roles", [], rolesCached)).value;
export const getCompanies = async (limit?: number) => (await attempt<CompanyCount[]>("companies", [], () => companiesCached(limit))).value;
export const getSitemapEntries = async () => (await attempt<{ path: string; lastModified: string }[]>("sitemapEntries", [], sitemapCached)).value;

/** A landing: null with ok means nothing matches (a 404); ok false means the index could not be read. */
export async function getLanding(p: { city?: string; role?: string; company?: string }): Promise<{ landing: Landing | null; ok: boolean }> {
  const r = await attempt<Landing | null>("landing", null, () => landingCached(p.city ?? "", p.role ?? "", p.company ?? ""));
  return { landing: r.value, ok: r.ok };
}

/** schema.org JobPosting for one job, or null when it cannot be built. */
export function jobJsonLd(job: Parameters<typeof site.jobPostingJsonLd>[0]): object | null {
  try {
    return site.jobPostingJsonLd(job);
  } catch (e) {
    logOnce("jobPostingJsonLd", e);
    return null;
  }
}

export function llmsText(stats: HomeStats | null): string | null {
  if (!stats) return null;
  try {
    return site.llmsTxt(stats);
  } catch (e) {
    logOnce("llmsTxt", e);
    return null;
  }
}

/** The search form's choices: from the index when it answers (with counts), else the fixed lists. */
export async function getFilterOptions(): Promise<FilterOptions> {
  const [roleCounts, cityCounts] = await Promise.all([getRoles(), getCities()]);
  const roles: Option[] = roleCounts.length
    ? roleCounts.filter((r) => r.open > 0).map((r) => ({ value: r.slug, label: r.label || roleLabel(r.role), count: r.open }))
    : ROLES.map((r) => ({ value: r, label: roleLabel(r) })).sort((a, b) => a.label.localeCompare(b.label));
  const known = new Set(cityCounts.map((c) => c.city));
  const cities: Option[] = [
    ...cityCounts.filter((c) => c.open > 0).map((c) => ({ value: c.slug, label: c.city, count: c.open })),
    // Cities the index has no open jobs in still belong in the list, after the others.
    ...CITY_NAMES.filter((n) => !known.has(n))
      .sort()
      .map((n) => ({ value: slugify(n), label: n })),
  ];
  // "Any software role" (the umbrella the search and landing pages understand) leads the list.
  const software = roles.find((r) => r.value === "software") ?? { value: "software", label: roleLabel("software") };
  return {
    roles: [software, ...roles.filter((r) => r.value !== "software")],
    cities,
    skills: [...SKILL_NAMES].sort(),
    types: [...EMPLOYMENT_TYPES],
    levels: [...LEVELS],
  };
}

/** A city given as a slug or a name ("bangalore", "Navi Mumbai") → its option, if known. */
export function findCity(cities: Option[], given: string): Option | undefined {
  if (!given) return undefined;
  const slug = slugify(given);
  const bySlug = cities.find((c) => c.value === slug);
  if (bySlug) return bySlug;
  const canon = canonicalCity(given.replace(/-/g, " "));
  return canon ? cities.find((c) => c.label === canon) : undefined;
}

export type ServerSearch = { ok: true; result: SearchResult } | { ok: false; status: number; message: string; retryAfter?: number };

/**
 * The home page's first render of a search: the same handler as GET /api/search, so it counts
 * against the visitor's own limit and is answered from the same cache.
 */
export async function searchForPage(state: SearchState, cityName: string | undefined): Promise<ServerSearch> {
  try {
    const incoming = await headers();
    const fwd = new Headers({ accept: "application/json" });
    for (const k of ["x-real-ip", "x-forwarded-for", "user-agent", "accept-language"]) {
      const v = incoming.get(k);
      if (v) fwd.set(k, v);
    }
    const url = new URL(`/api/search?${apiParams(state, cityName).toString()}`, SITE_URL);
    const res = await handleSearch(new Request(url, { headers: fwd }), await publicDeps());
    if (res.ok) return { ok: true, result: (await res.json()) as SearchResult };
    const body = (await res.json().catch(() => null)) as { message?: string; error?: string | { message?: string }; retry_after_seconds?: number } | null;
    const retry = Number(res.headers.get("retry-after") ?? body?.retry_after_seconds);
    const message = body?.message ?? (typeof body?.error === "string" ? body.error : body?.error?.message) ?? `search answered ${res.status}`;
    return { ok: false, status: res.status, message, ...(Number.isFinite(retry) && retry > 0 ? { retryAfter: Math.ceil(retry) } : {}) };
  } catch (e) {
    unstable_rethrow(e);
    logOnce("search (page)", e);
    return { ok: false, status: 503, message: "The index could not be read just now." };
  }
}
