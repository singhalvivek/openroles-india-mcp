/**
 * The home page's search lives in the URL: /?q=&role=&city=&years=&skills=&remote=&type=&level=&view=
 * Parsed the same way on the server (first render) and in the browser (every change after). The
 * city is a slug in the page's URL and a canonical name in the call to /api/search.
 *
 * The search box's sentence ("backend in Pune, 3 years") is read in the browser (lib/understand.ts)
 * and never goes into the URL; only its fields do. Without JavaScript the form sends the sentence
 * as `ask`, beside `said` (the sentence as the page showed it) and the filters; see parseState.
 */
import { understand, vocabulary } from "./understand.ts";

export const VIEWS = ["board", "gazette", "map"] as const;
export type View = (typeof VIEWS)[number];
export const DEFAULT_VIEW: View = "board";

export interface SearchState {
  q: string;
  role: string;
  /** A city slug ("navi-mumbai"). */
  city: string;
  /** Years of experience: jobs asking for no more than this. Empty for any. */
  years: string;
  skills: string[];
  remote: boolean;
  type: string;
  level: string;
  view: View;
}

/** A choice in the search form; value is a slug (city) or tag (role). */
export interface Option {
  value: string;
  label: string;
  count?: number;
}
export interface FilterOptions {
  roles: Option[];
  cities: Option[];
  skills: string[];
  types: string[];
  levels: string[];
}

export const EMPTY_STATE: SearchState = { q: "", role: "", city: "", years: "", skills: [], remote: false, type: "", level: "", view: DEFAULT_VIEW };

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

const first = (p: Params, k: string): string => {
  const v = p instanceof URLSearchParams ? p.get(k) : p[k];
  const s = Array.isArray(v) ? v[0] : v;
  return (s ?? "").trim();
};
const token = (s: string, max = 40) => (/^[a-z0-9][a-z0-9-]*$/.test(s.toLowerCase()) ? s.toLowerCase().slice(0, max) : "");

export const MAX_SKILLS = 8;
export const parseSkills = (s: string) =>
  [
    ...new Set(
      s
        .split(",")
        .map((x) => x.trim().toLowerCase().slice(0, 40))
        .filter(Boolean),
    ),
  ].slice(0, MAX_SKILLS);

function fields(get: (k: string) => string) {
  const years = get("years");
  // The search takes 0 to 30 years.
  const y = /^\d{1,2}$/.test(years) && Number(years) <= 30 ? String(Number(years)) : "";
  return {
    q: get("q").replace(/\s+/g, " ").slice(0, 200),
    role: token(get("role")),
    // Kept as given (a slug or a name like "Bangalore"); the server normalises it to a known slug.
    city: get("city").slice(0, 60),
    years: y,
    skills: parseSkills(get("skills")),
    remote: /^(1|true|yes|on)$/i.test(get("remote")),
    type: token(get("type"), 20),
    level: token(get("level"), 20),
  };
}

/**
 * The search a URL asks for. Without JavaScript the form also sends the box's sentence (`ask`)
 * and the sentence as the page showed it (`said`): an edited sentence decides the whole search
 * (read with the options' vocabulary when given, else every role and city but no skills), an
 * unchanged one leaves the filters to decide. `drop` is a chip's × without JavaScript ("city",
 * "skills:java").
 */
export function parseState(p: Params, options?: Partial<FilterOptions>): SearchState {
  const view = first(p, "view").toLowerCase();
  let s = fields((k) => first(p, k));
  const has = (k: string) => (p instanceof URLSearchParams ? p.has(k) : p[k] !== undefined);
  if (has("ask")) {
    const ask = first(p, "ask").slice(0, 300);
    if (ask.replace(/\s+/g, " ") !== first(p, "said").replace(/\s+/g, " ")) {
      const u = understand(ask, vocabulary(options)).fields;
      s = fields((k) => (k === "skills" ? u.skills.join(",") : k === "remote" ? (u.remote ? "1" : "") : String(u[k as keyof typeof u] ?? "")));
    }
  }
  const [drop = "", value = ""] = first(p, "drop").split(":");
  if (drop === "skills") s.skills = s.skills.filter((k) => k !== value.toLowerCase());
  else if (drop === "remote") s.remote = false;
  else if (["q", "role", "city", "years", "type", "level"].includes(drop)) s = { ...s, [drop]: "" };
  return { ...s, view: (VIEWS as readonly string[]).includes(view) ? (view as View) : DEFAULT_VIEW };
}

/** Anything that narrows the search (the view does not). */
export const hasFilters = (s: SearchState) => !!(s.q || s.role || s.city || s.years || s.skills.length || s.remote || s.type || s.level);

/** Only city and role: the cached landing data answers it, with no call to the search. */
export const landingOnly = (s: SearchState) => !(s.q || s.years || s.skills.length || s.remote || s.type || s.level);

/** One string per distinct search, for caching answers in the browser. Skills in any order are one search ("any of them"). */
export const filterKey = (s: SearchState) => JSON.stringify([s.q.toLowerCase(), s.role, s.city, s.years, [...s.skills].sort(), s.remote, s.type, s.level]);

/** The page's own query string: short, shareable, in a stable order. */
export function pageParams(s: SearchState): URLSearchParams {
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.role) p.set("role", s.role);
  if (s.city) p.set("city", s.city);
  if (s.years) p.set("years", s.years);
  if (s.skills.length) p.set("skills", s.skills.join(","));
  if (s.remote) p.set("remote", "1");
  if (s.type) p.set("type", s.type);
  if (s.level) p.set("level", s.level);
  if (s.view !== DEFAULT_VIEW || [...p.keys()].length) p.set("view", s.view);
  return p;
}
export const pageHref = (s: SearchState) => {
  const qs = pageParams(s).toString();
  return qs ? `/?${qs}` : "/";
};

/** The query for GET /api/search (docs/PUBLIC-SITE.md, flow 3); the city goes by its canonical name. */
export function apiParams(s: SearchState, cityName: string | undefined): URLSearchParams {
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.role) p.set("role", s.role);
  if (s.city) p.set("city", cityName ?? s.city);
  if (s.years) p.set("years", s.years);
  if (s.skills.length) p.set("skills", s.skills.join(","));
  if (s.remote) p.set("remote", "true");
  if (s.type) p.set("type", s.type);
  if (s.level) p.set("level", s.level);
  // As many as a landing page lists, so switching between them shows a like number of jobs.
  p.set("limit", String(RESULTS_LIMIT));
  p.set("view", s.view);
  return p;
}

/** The search as an RSS feed (GET /feed, src/feed.ts): the same filters, the newest jobs first. */
export function feedHref(s: SearchState, cityName: string | undefined): string {
  const p = apiParams(s, cityName);
  p.delete("limit");
  p.delete("view");
  const qs = p.toString();
  return qs ? `/feed?${qs}` : "/feed";
}

/** Jobs per search page (the search allows up to 50). */
export const RESULTS_LIMIT = 30;
