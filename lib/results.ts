/**
 * One shape for what the three lenses show, whether it came from a landing (the newest jobs for a
 * city or role, cached) or from the search (ranked, with strong / partial and why).
 */
import type { JobSummary, SearchHit, SearchResult } from "../src/search.ts";
import type { Landing } from "../src/site.ts";

export type ResultJob = JobSummary & Partial<Pick<SearchHit, "match" | "why" | "openings">>;

export interface Results {
  /** "newest": a landing's newest jobs; "search": ranked matches. */
  kind: "newest" | "search";
  /** Jobs matching (before repeats of one opening are folded). */
  total: number;
  /** Strong matches among the openings, for a search. */
  strong: number | null;
  jobs: ResultJob[];
  /** For a thin city search: where else the same search matches strongly. */
  similar: { city: string; openings: number }[];
  notes: string[];
}

export const NO_RESULTS: Results = { kind: "newest", total: 0, strong: null, jobs: [], similar: [], notes: [] };

/** A landing's newest jobs. They come from the search too, but a list of the newest is not a set of matches: no strong / partial. */
export const fromLanding = (l: Landing): Results => ({
  kind: "newest",
  total: l.total,
  strong: null,
  jobs: l.jobs.map((j) => {
    const { match: _match, why: _why, ...job } = j as ResultJob;
    return job;
  }),
  similar: [],
  notes: [],
});

export const fromSearch = (r: SearchResult): Results => ({
  kind: "search",
  total: r.total,
  strong: r.strong,
  jobs: r.jobs,
  similar: r.similar_in_other_cities ?? [],
  notes: r.notes ?? [],
});

/** A message above the results when the search could not run as asked. */
export type Notice =
  | { kind: "limited"; seconds: number; fallback: boolean }
  | { kind: "unavailable"; text: string; fallback: boolean }
  | { kind: "offline"; text: string };
