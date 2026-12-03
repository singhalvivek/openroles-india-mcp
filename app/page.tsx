import type { Metadata } from "next";
import Link from "next/link";
import { AskDemo, type DemoExample } from "../components/home/AskDemo.tsx";
import { ConnectPicker, type ConnectLinks } from "../components/home/ConnectPicker.tsx";
import home from "../components/home/Home.module.css";
import { JsonLd } from "../components/JsonLd.tsx";
import { SearchApp } from "../components/search/SearchApp.tsx";
import { findCity, getCities, getFilterOptions, getHomeStats, getLanding, getRoles, searchForPage } from "../lib/data.ts";
import { LISTED_DAYS, MCP_URL } from "../lib/env.ts";
import { experienceOrLevel, fmtDay, fmtNum, fmtStamp, levelLabel, placesText, postedOf, typeLabel } from "../lib/format.ts";
import { itemListLd, organizationLd, websiteLd } from "../lib/jsonld.ts";
import { lensFontVariables } from "../lib/lens-fonts.ts";
import { pageMeta } from "../lib/meta.ts";
import { fromLanding, fromSearch, NO_RESULTS, type Notice, type Results } from "../lib/results.ts";
import { hasFilters, landingOnly, parseState, type FilterOptions, type SearchState } from "../lib/search-state.ts";
import { roleLabel } from "../src/site.ts";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The URL's search, with the city and role checked against what the index knows. */
async function resolve(searchParams: SearchParams): Promise<{ state: SearchState; options: FilterOptions }> {
  const [options, sp] = await Promise.all([getFilterOptions(), searchParams]);
  const raw = parseState(sp, options);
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

/** The questions the opening exchange shows; each answer is that city and role's newest jobs. */
const DEMOS = [
  { city: "pune", cityName: "Pune", role: "backend", prompt: "Show me backend jobs in Pune" },
  { city: "bengaluru", cityName: "Bengaluru", role: "data-analytics", prompt: "Any data analyst openings in Bengaluru?" },
  { city: "gurugram", cityName: "Gurugram", role: "product-project", prompt: "Product manager roles in Gurugram" },
];

async function demoExamples(): Promise<DemoExample[]> {
  const found = await Promise.all(DEMOS.map(async (d) => ({ d, r: await getLanding({ city: d.city, role: d.role }) })));
  return found.flatMap(({ d, r }) =>
    r.landing && r.landing.jobs.length
      ? [
          {
            prompt: d.prompt,
            call: `role: "${d.role}", city: "${d.cityName}"`,
            total: r.landing.total,
            href: r.landing.path,
            jobs: r.landing.jobs.slice(0, 3).map((j) => ({
              title: j.title,
              company: j.company,
              place: placesText(j, 1),
              experience: experienceOrLevel(j) ?? "",
              posted: fmtDay(postedOf(j)),
              url: j.url,
            })),
          },
        ]
      : [],
  );
}

/** One-click installs: Cursor takes the config as base64 JSON, VS Code as URL-encoded JSON. */
const connectLinks = (): ConnectLinks => ({
  mcpUrl: MCP_URL,
  cursorInstall: `cursor://anysphere.cursor-deeplink/mcp/install?name=openroles-india&config=${Buffer.from(JSON.stringify({ url: MCP_URL })).toString("base64")}`,
  vscodeInstall: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "openroles-india", type: "http", url: MCP_URL }))}`,
});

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
  const searching = hasFilters(state);
  // No search and no view named in the URL: the three views one after another.
  const frontPage = !searching && !(await searchParams).view;
  const [stats, first, demos, cities, roles] = await Promise.all([
    getHomeStats(),
    firstResults(state, options),
    searching ? Promise.resolve([]) : demoExamples(),
    getCities(12),
    getRoles(),
  ]);
  const topRoles = roles.filter((r) => r.open > 0 && r.role !== "software").slice(0, 12);

  return (
    <div className={`wrap ${lensFontVariables}`}>
      <JsonLd data={[websiteLd(), organizationLd(), itemListLd(searching ? describe(state, options) : "Newest jobs in India", first.results.jobs)]} />
      {searching ? (
        <section className={home.compact} aria-labelledby="intro-title">
          <h1 id="intro-title">{describe(state, options)}</h1>
          <p>
            Or ask your AI for it: <Link href="/#connect-title">set it up in a minute</Link>.
          </p>
        </section>
      ) : (
        <section className={`${home.hero} ${home.heroGrid}`} aria-labelledby="intro-title">
          <div className={home.heroMain}>
            <p className={home.kicker}>
              {stats && stats.open > 0 ? (
                <>
                  Free · no sign-up · {fmtNum(stats.open)} jobs from {fmtNum(stats.companies)} employers&rsquo; own careers pages
                </>
              ) : (
                <>Free · no sign-up · jobs from employers&rsquo; own careers pages</>
              )}
            </p>
            <h1 id="intro-title" className={home.title}>
              Ask your AI for jobs in India.
            </h1>
            <p className={home.lede}>
              OpenRoles India reads employers&rsquo; own careers pages every 2 hours. Add it to Claude, ChatGPT, Gemini or Cursor once, then ask in
              plain words, the way you&rsquo;d ask a friend who knows who&rsquo;s hiring.
            </p>
            <AskDemo examples={demos} />
          </div>
          <ConnectPicker links={connectLinks()} />
        </section>
      )}

      {searching ? null : (
        <div className={home.searchHead}>
          <h2 className={home.searchTitle}>Or search right here</h2>
          <p className={home.searchMeta}>
            {stats && stats.open > 0 ? (
              <>
                <strong>{fmtNum(stats.open)}</strong> open jobs posted in the last {LISTED_DAYS} days, from <strong>{fmtNum(stats.companies)}</strong>{" "}
                employers in {fmtNum(stats.cities)} cities.{" "}
              </>
            ) : null}
            Refreshed every 2 hours
            {stats?.lastRefresh ? (
              <>
                ; last at <time dateTime={stats.lastRefresh}>{fmtStamp(stats.lastRefresh)}</time>
              </>
            ) : null}
            {stats && stats.postedToday > 0 ? <>, with {fmtNum(stats.postedToday)} posted today</> : null}.
          </p>
        </div>
      )}

      <SearchApp
        initialState={state}
        initialResults={first.results}
        initialNotice={first.notice}
        options={options}
        listedDays={LISTED_DAYS}
        lastRefresh={stats?.lastRefresh ?? null}
        totals={stats ? { open: stats.open, companies: stats.companies } : null}
        frontPage={frontPage}
      />

      {cities.length || topRoles.length ? (
        <nav className={home.browse} aria-label="Browse jobs">
          {cities.length ? (
            <section aria-labelledby="by-city">
              <h2 id="by-city">Jobs by city</h2>
              <ul className={home.browseList}>
                {cities.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/jobs/${c.slug}`}>{c.city}</Link>
                    <span>{fmtNum(c.open)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {topRoles.length ? (
            <section aria-labelledby="by-role">
              <h2 id="by-role">Jobs by role</h2>
              <ul className={home.browseList}>
                {topRoles.map((r) => (
                  <li key={r.slug}>
                    <Link href={`/roles/${r.slug}`}>{r.label}</Link>
                    <span>{fmtNum(r.open)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
