import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "../components/JsonLd.tsx";
import { SearchApp } from "../components/search/SearchApp.tsx";
import { findCity, getFilterOptions, getHomeStats, getLanding, searchForPage } from "../lib/data.ts";
import { LISTED_DAYS, SOURCES } from "../lib/env.ts";
import { fmtNum, fmtStamp, levelLabel, typeLabel } from "../lib/format.ts";
import { itemListLd, organizationLd, websiteLd } from "../lib/jsonld.ts";
import { lensFontVariables } from "../lib/lens-fonts.ts";
import { pageMeta } from "../lib/meta.ts";
import { fromLanding, fromSearch, NO_RESULTS, type Notice, type Results } from "../lib/results.ts";
import { hasFilters, landingOnly, parseState, type FilterOptions, type SearchState } from "../lib/search-state.ts";
import { roleLabel } from "../src/site.ts";
import styles from "./page.module.css";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The URL's search, with the city and role checked against what the index knows. */
async function resolve(searchParams: SearchParams): Promise<{ state: SearchState; options: FilterOptions }> {
  const [options, sp] = await Promise.all([getFilterOptions(), searchParams]);
  const raw = parseState(sp);
  const city = findCity(options.cities, raw.city)?.value ?? "";
  const role = options.roles.some((r) => r.value === raw.role) ? raw.role : "";
  return { state: { ...raw, city, role }, options };
}

/** The first results, rendered on the server: a cached landing when it answers, else the search itself. */
async function firstResults(state: SearchState, options: FilterOptions): Promise<{ results: Results; notice: Notice | null }> {
  const newest = () => getLanding({ ...(state.city ? { city: state.city } : {}), ...(state.role ? { role: state.role } : {}) });
  if (landingOnly(state)) {
    const r = await newest();
    if (r.landing) return { results: fromLanding(r.landing), notice: null };
    if (r.ok) return { results: NO_RESULTS, notice: null };
    return { results: NO_RESULTS, notice: { kind: "unavailable", text: "The index could not be read just now. Try again in a minute.", fallback: false } };
  }
  const s = await searchForPage(state, options.cities.find((c) => c.value === state.city)?.label);
  if (s.ok) return { results: fromSearch(s.result), notice: null };
  const fb = await newest();
  const results = fb.landing ? fromLanding(fb.landing) : NO_RESULTS;
  const fallback = !!fb.landing;
  if (s.status === 429) return { results, notice: { kind: "limited", seconds: s.retryAfter ?? 60, fallback } };
  // The gate's own words (maintenance, a blocked caller) and a refused parameter are worth showing as given.
  const why = [400, 403, 503].includes(s.status) ? `${s.message.charAt(0).toUpperCase()}${s.message.slice(1).replace(/\.?$/, ".")}` : "The search could not run just now.";
  return { results, notice: { kind: "unavailable", text: `${why}${fallback ? " Showing the newest jobs instead." : ""}`, fallback } };
}

/** "Backend jobs in Pune, 2 years' experience, java" */
function describe(state: SearchState, options: FilterOptions) {
  const role = state.role ? (options.roles.find((r) => r.value === state.role)?.label ?? roleLabel(state.role)) : "";
  const city = options.cities.find((c) => c.value === state.city)?.label;
  const head = `${state.remote ? "Remote " : ""}${role ? `${role} jobs` : state.remote ? "jobs" : "Jobs"} in ${city ?? "India"}`;
  const more = [
    state.q && `“${state.q}”`,
    state.years && `${state.years} years’ experience`,
    state.skills.length && state.skills.join(", "),
    state.type && typeLabel(state.type),
    state.level && levelLabel(state.level),
  ].filter(Boolean);
  return more.length ? `${head}: ${more.join(", ")}` : head;
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { state, options } = await resolve(searchParams);
  if (!hasFilters(state)) {
    return pageMeta({
      title: "OpenRoles India: jobs from employers' own careers pages",
      absoluteTitle: true,
      description:
        "Search open jobs located in India, read straight from employers' own careers boards and refreshed every 2 hours. No reposts, no portals, no sign-up.",
      path: "/",
    });
  }
  const title = describe(state, options);
  const description = `${title}, read straight from employers' own careers pages and refreshed every 2 hours.`;
  // City and role alone have a landing page with the same jobs: that is the page to index.
  if (landingOnly(state)) {
    const path = state.city && state.role ? `/jobs/${state.city}/${state.role}` : state.city ? `/jobs/${state.city}` : `/roles/${state.role}`;
    return pageMeta({ title, description, path });
  }
  return pageMeta({ title, description, path: "/", index: false });
}

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const { state, options } = await resolve(searchParams);
  const [stats, first] = await Promise.all([getHomeStats(), firstResults(state, options)]);

  return (
    <div className={`wrap ${lensFontVariables}`}>
      <JsonLd data={[websiteLd(), organizationLd(), itemListLd(hasFilters(state) ? describe(state, options) : "Newest jobs in India", first.results.jobs)]} />
      <section className={styles.intro} aria-labelledby="intro-title">
        <h1 id="intro-title" className={styles.title}>
          Jobs in India, straight from employers&rsquo; own careers pages.
        </h1>
        <p className={styles.lede}>
          {stats && stats.open > 0 ? (
            <>
              <strong>{fmtNum(stats.open)}</strong> open jobs posted in the last {LISTED_DAYS} days, at <strong>{fmtNum(stats.companies)}</strong>{" "}
              employers in {fmtNum(stats.cities)} cities, read from their own {SOURCES.slice(0, -1).join(", ")} and {SOURCES.at(-1)} boards.
            </>
          ) : (
            <>Open jobs read from employers&rsquo; own {SOURCES.slice(0, -1).join(", ")} and {SOURCES.at(-1)} boards.</>
          )}{" "}
          No reposts, no job portals, no sign-up.
        </p>
        <p className={styles.meta}>
          Refreshed every 2 hours
          {stats?.lastRefresh ? (
            <>
              ; last at <time dateTime={stats.lastRefresh}>{fmtStamp(stats.lastRefresh)}</time>
            </>
          ) : null}
          {stats && stats.postedToday > 0 ? <>, with {fmtNum(stats.postedToday)} posted today</> : null}.{" "}
          <Link href="/connect">Search it from Claude, ChatGPT or Cursor</Link>.
        </p>
      </section>

      <SearchApp
        initialState={state}
        initialResults={first.results}
        initialNotice={first.notice}
        options={options}
        listedDays={LISTED_DAYS}
        lastRefresh={stats?.lastRefresh ?? null}
        totals={stats ? { open: stats.open, companies: stats.companies } : null}
      />
    </div>
  );
}
