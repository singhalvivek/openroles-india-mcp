import { ADAPTERS } from "./ats/index.ts";
import { slugsFor } from "./ats/common.ts";
import { mapLimit, type Http } from "./http.ts";
import type { CompanyEntry } from "./refresh.ts";
import { companyName, junkTitle } from "./text.ts";
import type { AtsId } from "./types.ts";

/**
 * Where a name is guessed. Lever's EU instance is reached only through seed boards; so are
 * SuccessFactors, Oracle and Eightfold boards, which live on each employer's own host and cannot
 * be guessed from a name.
 */
export const GUESS_ATS: AtsId[] = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "recruitee", "personio", "teamtailor", "keka", "zoho"];

/** A guessed name as a board, where a board is more than the name: Zoho Recruit boards are hosts. */
const GUESS_SLUG: Partial<Record<AtsId, (name: string) => string>> = { zoho: (s) => `${s}.zohorecruit.in` };

/**
 * A board joins the list only with a job in India published in the last year. Abandoned
 * SmartRecruiters accounts keep years-old postings live (2026-11-23: Lendingkart, Upstox and
 * Whatfix boards with one stale or test posting each), and a guessed name lands on them easily.
 */
export const FRESH_DAYS = 365;

export interface Found {
  ats: AtsId;
  slug: string;
  name: string;
  india_jobs: number;
  total_jobs: number;
  /** The newest India job's first-published date. */
  latest_india: string | null;
  careers_url: string;
}

/** Reads one board; an empty or missing board, or one that fails, is not found. */
export async function checkBoard(ats: AtsId, slug: string, http: Http, fallbackName: string): Promise<Found | null> {
  const adapter = ADAPTERS[ats];
  const l = await adapter.list(slug, http).catch(() => null);
  // SmartRecruiters answers 200 with no postings for any company id, so an empty board counts as none.
  if (!l || l.total === 0) return null;
  const jobs = l.jobs.filter((j) => !junkTitle(j.title));
  const dates = jobs.map((j) => j.published_at).filter((d): d is string => !!d).sort();
  return {
    ats,
    slug,
    name: companyName(l.company?.trim() || fallbackName),
    india_jobs: jobs.length,
    total_jobs: l.total,
    latest_india: dates.at(-1) ?? null,
    careers_url: adapter.boardUrl(slug),
  };
}

/** Tries a company name on every ATS in GUESS_ATS, a few spellings each; returns each board that exists. */
export async function probe(name: string, http: Http, only: AtsId[] = GUESS_ATS): Promise<Found[]> {
  const found = await Promise.all(
    only.map(async (ats) => {
      for (const guess of slugsFor(name)) {
        const slug = GUESS_SLUG[ats]?.(guess) ?? guess;
        const hit = await checkBoard(ats, slug, http, name);
        if (hit) return hit;
      }
      return null;
    }),
  );
  return found.filter((f): f is Found => f !== null);
}

export interface Seed {
  names: string[];
  boards: Partial<Record<AtsId, string[]>>;
  /** "<ats>/<slug>" → why it is kept out: aggregators reposting other employers' jobs, test accounts. */
  exclude?: Record<string, string>;
}

/** Two seeds as one: names and boards from both, and every exclusion. */
export function mergeSeeds(a: Seed, b: Partial<Seed>): Seed {
  const boards: Seed["boards"] = { ...a.boards };
  for (const [ats, slugs] of Object.entries(b.boards ?? {}) as [AtsId, string[]][]) boards[ats] = [...(boards[ats] ?? []), ...slugs];
  return { names: [...a.names, ...(b.names ?? [])], boards, exclude: { ...a.exclude, ...b.exclude } };
}

export interface DiscoveryResult {
  companies: CompanyEntry[];
  added: number;
  /** Boards that exist but list no job in India: real employers, not in the index for now. */
  no_india: string[];
  /** Boards whose India jobs are all older than FRESH_DAYS: abandoned accounts, mostly. */
  stale: string[];
  /** Entries taken out of the list, with why (only when rechecking). */
  dropped: string[];
}

const keyOf = (ats: string, slug: string) => `${ats}/${slug.toLowerCase()}`;

/**
 * Grows the company list: every seed board and every seed name is checked; boards with a recent
 * job in India join the list. Entries already in it stay, with counts updated where checked.
 * With `recheck`, every existing entry is read again and those that no longer qualify are dropped,
 * and no names are tried.
 */
export async function discover(
  seed: Seed,
  existing: CompanyEntry[],
  http: Http,
  opts: { log?: (m: string) => void; concurrency?: number; recheck?: boolean; now?: number } = {},
): Promise<DiscoveryResult> {
  const today = new Date(opts.now ?? Date.now()).toISOString().slice(0, 10);
  const cutoff = new Date((opts.now ?? Date.now()) - FRESH_DAYS * 86_400_000).toISOString();
  const exclude = Object.fromEntries(Object.entries(seed.exclude ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const byKey = new Map<string, CompanyEntry>();
  const dropped: string[] = [];
  for (const c of existing) {
    const why = exclude[keyOf(c.ats, c.slug)];
    if (why) dropped.push(`${c.ats}/${c.slug}: ${why}`);
    else byKey.set(keyOf(c.ats, c.slug), c);
  }
  const noIndia: string[] = [];
  const stale: string[] = [];
  let added = 0;

  /** Adds or updates an entry; returns why not, if it does not qualify. */
  const keep = (f: Found): string | null => {
    const key = keyOf(f.ats, f.slug);
    if (exclude[key]) return exclude[key]!;
    const prev = byKey.get(key);
    if (!f.india_jobs) {
      noIndia.push(`${f.ats}/${f.slug} (${f.name}, ${f.total_jobs} jobs)`);
      return "no job in India";
    }
    if (f.latest_india && f.latest_india < cutoff) {
      stale.push(`${f.ats}/${f.slug} (${f.name}, newest India job ${f.latest_india.slice(0, 10)})`);
      return `newest India job published ${f.latest_india.slice(0, 10)}`;
    }
    if (!prev) added++;
    byKey.set(key, { ats: f.ats, slug: prev?.slug ?? f.slug, name: companyName(prev?.name ?? f.name), india_jobs: f.india_jobs, total_jobs: f.total_jobs, checked: today });
    return null;
  };

  if (opts.recheck) {
    let n = 0;
    await mapLimit([...byKey.values()], opts.concurrency ?? 8, async (c) => {
      const f = await checkBoard(c.ats, c.slug, http, c.name);
      // A board that cannot be read now may be down: it stays until a read says otherwise.
      const why = f ? keep(f) : null;
      if (why) {
        byKey.delete(keyOf(c.ats, c.slug));
        dropped.push(`${c.ats}/${c.slug}: ${why}`);
      }
      if (++n % 25 === 0) opts.log?.(`rechecked ${n}`);
    });
  } else {
    // Lever and Ashby do not name the employer, so a seed board is named after its slug until edited.
    const pretty = (slug: string) => slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const seedBoards = Object.entries(seed.boards).flatMap(([ats, slugs]) => (slugs ?? []).map((slug) => [ats as AtsId, slug] as const));
    await mapLimit(seedBoards, opts.concurrency ?? 8, async ([ats, slug]) => {
      if (exclude[keyOf(ats, slug)]) return;
      const f = await checkBoard(ats, slug, http, pretty(slug));
      if (f) keep(f);
    });
    opts.log?.(`seed boards: ${seedBoards.length} checked, ${added} added`);

    const names = [...new Map(seed.names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()].filter(Boolean);
    let n = 0;
    await mapLimit(names, opts.concurrency ?? 8, async (name) => {
      for (const f of await probe(name, http)) keep(f);
      if (++n % 25 === 0) opts.log?.(`names: ${n}/${names.length}, ${added} boards added so far`);
    });
  }

  const companies = [...byKey.values()].sort((a, b) => (b.india_jobs ?? 0) - (a.india_jobs ?? 0) || a.name.localeCompare(b.name));
  return { companies, added, no_india: noIndia.sort(), stale: stale.sort(), dropped: dropped.sort() };
}
