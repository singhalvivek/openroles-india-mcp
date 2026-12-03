/**
 * The home page's search lives in the URL: /?q=&role=&city=&years=&skills=&remote=&type=&level=&view=
 * Parsed the same way on the server (first render) and in the browser (every change after). The
 * city is a slug in the page's URL and a canonical name in the call to /api/search.
 */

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

export function parseState(p: Params): SearchState {
  const years = first(p, "years");
  // The search takes 0 to 30 years.
  const y = /^\d{1,2}$/.test(years) && Number(years) <= 30 ? String(Number(years)) : "";
  const view = first(p, "view").toLowerCase();
  return {
    q: first(p, "q").replace(/\s+/g, " ").slice(0, 200),
    role: token(first(p, "role")),
    // Kept as given (a slug or a name like "Bangalore"); the server normalises it to a known slug.
    city: first(p, "city").slice(0, 60),
    years: y,
    skills: parseSkills(first(p, "skills")),
    remote: /^(1|true|yes|on)$/i.test(first(p, "remote")),
    type: token(first(p, "type"), 20),
    level: token(first(p, "level"), 20),
    view: (VIEWS as readonly string[]).includes(view) ? (view as View) : DEFAULT_VIEW,
  };
}

/** Anything that narrows the search (the view does not). */
export const hasFilters = (s: SearchState) => !!(s.q || s.role || s.city || s.years || s.skills.length || s.remote || s.type || s.level);

/** Only city and role: the cached landing data answers it, with no call to the search. */
export const landingOnly = (s: SearchState) => !(s.q || s.years || s.skills.length || s.remote || s.type || s.level);

/** One string per distinct search, for caching answers in the browser. */
export const filterKey = (s: SearchState) => JSON.stringify([s.q.toLowerCase(), s.role, s.city, s.years, s.skills, s.remote, s.type, s.level]);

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

/** Jobs per search page (the search allows up to 50). */
export const RESULTS_LIMIT = 30;
