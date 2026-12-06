/**
 * The career-site reader: employers' own career sites that publish schema.org JobPosting data,
 * found through their sitemaps (data/sites.json). Built to cost a site little on every pass:
 *
 * - each sitemap is a conditional request, so an unchanged one is a 304 and no body;
 * - a job page is read once, when its URL is new or its lastmod moves; pages found outside India,
 *   without JobPosting, expired or gone are remembered and not read again (for 180 days);
 * - at most 50 pages a site a pass, one request a second (the caller's FetchHttp), robots.txt obeyed;
 * - a site that refuses (403, 429, a challenge) is counted, never worked around, and after 3
 *   refusals in a row is not read again and its jobs close.
 *
 * A site's jobs then go through store.syncBoard like an ATS board's, so closing, holding a board
 * that suddenly lists nothing, boilerplate and fingerprints work the same.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { readSitePage, siteJobId, type PageOutcome } from "../ats/site.ts";
import { mapLimit, type Http } from "../http.ts";
import { INDEX_VERSION, SITES_LOCK, type Kv } from "../kv.ts";
import { inWindow, type Store } from "../store.ts";
import { junkTitle } from "../text.ts";
import type { Board, Job } from "../types.ts";
import { readRobots, readSitemap, robotsAllow, type SitemapEntry } from "./sitemap.ts";
import * as S from "./state.ts";

/** One career site, as data/sites.json lists it. */
export interface SiteEntry {
  /** The site's host, e.g. careers.example.com: its board slug, and the host of its job ids. */
  host: string;
  name: string;
  /** Its sitemap files (or sitemap indexes), as robots.txt or the site names them. */
  sitemaps: string[];
  /** A regex (its source) matching the URLs of its job pages; other URLs in the sitemaps are ignored. */
  job_pattern: string;
}

/** A site's entry checked: a mistake in data/sites.json stops the pass with what is wrong, rather than reading the wrong pages. */
export function checkSite(x: Partial<SiteEntry>): SiteEntry {
  const where = `data/sites.json, ${x.host ?? "an entry with no host"}`;
  if (!x.host || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(x.host)) throw new Error(`${where}: host must be a bare host name, e.g. careers.example.com`);
  if (!x.name?.trim()) throw new Error(`${where}: no name`);
  if (!Array.isArray(x.sitemaps) || !x.sitemaps.length || !x.sitemaps.every((u) => /^https?:\/\//.test(u))) throw new Error(`${where}: sitemaps must be a list of URLs`);
  if (typeof x.job_pattern !== "string" || !x.job_pattern) throw new Error(`${where}: no job_pattern`);
  try {
    new RegExp(x.job_pattern);
  } catch (e) {
    throw new Error(`${where}: job_pattern is not a regex (${(e as Error).message})`);
  }
  return { host: x.host.toLowerCase(), name: x.name.trim(), sitemaps: x.sitemaps, job_pattern: x.job_pattern };
}

export function loadSites(path: string): SiteEntry[] {
  return (JSON.parse(readFileSync(path, "utf8")) as Partial<SiteEntry>[]).map(checkSite);
}

export interface SitesStats {
  sites: number;
  /** Sites whose sitemaps were read and whose jobs were brought up to date. */
  read: number;
  /** Sites not read: refused 3 times in a row. */
  skipped: string[];
  /** Sites that refused this pass (403, 429, a challenge), with what they answered. */
  refused: string[];
  /** Sites that could not be read (a sitemap missing or failing): their jobs stay as they were. */
  failed: { site: string; error: string }[];
  sitemaps_read: number;
  /** Sitemaps that answered 304: nothing to fetch. */
  sitemaps_unchanged: number;
  pages_read: number;
  /** Pages that failed (5xx, a dropped connection): tried again next pass. */
  pages_failed: number;
  /** Pages robots.txt forbids: remembered, not read. */
  pages_disallowed: number;
  /** New or changed pages left for later passes, by the page cap or the space guard. */
  pages_waiting: number;
  open_jobs: number;
  added: number;
  closed: number;
  reopened: number;
  written: number;
  /** Sites that suddenly listed no India jobs: their jobs stay open until the next read agrees. */
  held: string[];
  /** URL rows forgotten (180 days). */
  forgotten: number;
  /** Set when the database is too big for new pages to be read. */
  space_guard: string | null;
  /** The database's size after the pass. */
  mb: number;
  seconds: number;
  /** Why nothing was read, when another pass held the lock or one ran too recently. */
  note?: string;
}

export interface SitesOptions {
  /** Sites read at once (default 20); each site's own requests go one at a time, a second apart, by the Http given. */
  concurrency?: number;
  /** Pages read a site a pass, new or changed (default 50). */
  maxPages?: number;
  /** Sitemap files read a site a pass, indexes included (default 20). */
  maxSitemaps?: number;
  /** Above this size (MB, default 420) no page is read, so the free database never fills. */
  maxDbMb?: number;
  /** The database's size in bytes; tests hand in their own (PGlite in memory). */
  dbBytes?: () => Promise<number>;
  /** The product token robots.txt groups are matched by. */
  agent?: string;
  /** How a crawl delay is waited out; tests make it instant. */
  sleep?: (ms: number) => Promise<void>;
  log?: (m: string) => void;
  kv?: Kv;
  /** A pass that starts this soon after the last one started does nothing (two triggers, one pass). */
  minGapMinutes?: number;
}

export const MAX_REFUSALS = 3;
const MB = 1024 * 1024;
/** A pass that dies keeps the lock no longer than this. */
const LOCK_SECONDS = 3 * 3600;

const emptyStats = (sites: SiteEntry[]): SitesStats => ({
  sites: sites.length,
  read: 0,
  skipped: [],
  refused: [],
  failed: [],
  sitemaps_read: 0,
  sitemaps_unchanged: 0,
  pages_read: 0,
  pages_failed: 0,
  pages_disallowed: 0,
  pages_waiting: 0,
  open_jobs: 0,
  added: 0,
  closed: 0,
  reopened: 0,
  written: 0,
  held: [],
  forgotten: 0,
  space_guard: null,
  mb: 0,
  seconds: 0,
});

const databaseBytes = async (store: Store) => Number((await store.db.query(`select pg_database_size(current_database()) as n`))[0]?.n ?? 0);

/**
 * One pass over every site. With a Kv (Redis) it first takes the lock lock:sites and returns at
 * once if another pass holds it; when done it sets index:version, which retires the public site's
 * cached answers, and lets the lock go. The pass is recorded in runs as kind "sites".
 */
export async function refreshSites(store: Store, sites: SiteEntry[], http: Http, opts: SitesOptions = {}): Promise<SitesStats> {
  const started = store.now();
  if (opts.minGapMinutes) {
    const last = await store.lastRun("sites");
    const since = last ? (started.getTime() - Date.parse(last.started_at)) / 60_000 : Infinity;
    if (since < opts.minGapMinutes)
      return { ...emptyStats(sites), note: `the last pass started ${Math.round(since)} minutes ago (under ${opts.minGapMinutes}): nothing read` };
  }
  const kv = opts.kv;
  if (!kv) return readSites(store, sites, http, opts, started);
  const token = `${started.toISOString()} ${randomUUID()}`;
  if (!(await kv.set(SITES_LOCK, token, { ex: LOCK_SECONDS, nx: true }))) {
    const since = (await kv.get(SITES_LOCK))?.split(" ")[0];
    return { ...emptyStats(sites), note: `another pass holds ${SITES_LOCK}${since ? ` (since ${since})` : ""}: nothing read` };
  }
  try {
    const stats = await readSites(store, sites, http, opts, started);
    await kv.set(INDEX_VERSION, (await store.lastRun("sites"))!.finished_at);
    return stats;
  } finally {
    if ((await kv.get(SITES_LOCK)) === token) await kv.del(SITES_LOCK);
  }
}

async function readSites(store: Store, sites: SiteEntry[], http: Http, opts: SitesOptions, started: Date): Promise<SitesStats> {
  const clock = Date.now();
  const stats = emptyStats(sites);
  const bytes = opts.dbBytes ?? (() => databaseBytes(store));
  const max = opts.maxDbMb ?? 420;
  const mb = (await bytes()) / MB;
  if (mb > max) stats.space_guard = `the database is ${Math.round(mb)} MB, over ${max} MB: no pages read; sitemaps still close jobs`;
  stats.forgotten = await S.forget(store.db, started);
  let done = 0;
  await mapLimit(sites, opts.concurrency ?? 20, async (s) => {
    await readSite(store, s, http, opts, started, mb > max, stats);
    if (++done % 25 === 0) opts.log?.(`${done}/${sites.length} sites read`);
  });
  stats.mb = Math.round(((await bytes()) / MB) * 10) / 10;
  stats.seconds = Math.round((Date.now() - clock) / 1000);
  await store.recordRun("sites", started, new Date(started.getTime() + (Date.now() - clock)), stats);
  return stats;
}

interface Walk {
  /** Files that answered 200. */
  read: S.Pass["read"];
  /** Each urlset file read: its job-page URLs. */
  listed: Map<string, SitemapEntry[]>;
  /** Files that answered 304. */
  unchanged: string[];
  /** Some files were not reached (the per-site cap): what is stored for them stands. */
  capped: boolean;
  refused?: string;
}

/** Reads a site's sitemaps, following indexes, at most `max` files; a file that answers 304 stands for what was stored from it. */
async function walkSitemaps(s: SiteEntry, http: Http, stored: Map<string, S.StoredSitemap>, max: number): Promise<Walk> {
  const pattern = new RegExp(s.job_pattern);
  const w: Walk = { read: [], listed: new Map(), unchanged: [], capped: false };
  const queue = [...s.sitemaps];
  const seen = new Set<string>();
  for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
    if (seen.has(url)) continue;
    if (seen.size >= max) {
      w.capped = true;
      break;
    }
    seen.add(url);
    const prev = stored.get(url) ?? null;
    const r = await readSitemap(url, http, prev);
    if (r.status === "refused") return { ...w, refused: r.why };
    if (r.status === "unchanged") {
      if (!prev) throw new Error(`sitemap ${url} answered 304 to a request that asked for it whole`);
      w.unchanged.push(url);
      if (prev.kind === "index") queue.push(...prev.children);
    } else if (r.sitemap.kind === "index") {
      const children = r.sitemap.entries.map((e) => e.loc);
      w.read.push({ url, kind: "index", validators: r.validators, children });
      queue.push(...children);
    } else {
      w.read.push({ url, kind: "urlset", validators: r.validators, children: [] });
      w.listed.set(
        url,
        r.sitemap.entries.filter((e) => pattern.test(e.loc) && siteJobId(s.host, e.loc)),
      );
    }
  }
  return w;
}

/** Newest lastmod first; pages without one last. */
const byLastmod = (a: [string, string | null], b: [string, string | null]) => (b[1] ?? "").localeCompare(a[1] ?? "");

const pathOf = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
};

async function readSite(store: Store, s: SiteEntry, http: Http, opts: SitesOptions, started: Date, full: boolean, stats: SitesStats) {
  const board: Board = { ats: "site", slug: s.host, name: s.name };
  const db = store.db;
  if ((await S.refusals(db, s.host)) >= MAX_REFUSALS) {
    stats.skipped.push(s.host);
    return;
  }
  // A refusal ends the site's pass with nothing written: the next pass starts from what was stored.
  const refuse = async (why: string) => {
    const n = await S.recordRefusal(db, s.host, why, started);
    const dropped = n >= MAX_REFUSALS;
    await store.boardError(board, `refused: ${why} (${n} in a row${dropped ? "; not read again, and its jobs are closed" : ""})`, started);
    if (dropped) stats.closed += await store.closeBoard(board, started);
    stats.refused.push(`${s.host}: ${why}`);
  };
  try {
    const walk = await walkSitemaps(s, http, await S.storedSitemaps(db, s.host), opts.maxSitemaps ?? 20);
    stats.sitemaps_read += walk.read.length;
    stats.sitemaps_unchanged += walk.unchanged.length;
    if (walk.refused) return await refuse(walk.refused);

    // The site's job pages now: as the files read list them, and as stored for the files that did not change.
    const stored = await S.storedUrls(db, s.host);
    const kept = new Set(walk.capped ? [...stored.values()].map((r) => r.sitemap).filter((f) => !walk.listed.has(f)) : walk.unchanged);
    const listed = new Map<string, string | null>();
    for (const r of stored.values()) if (r.listed && kept.has(r.sitemap)) listed.set(r.url, r.lastmod);
    for (const entries of walk.listed.values()) for (const e of entries) listed.set(e.loc, e.lastmod);

    // Pages to read: new ones, and jobs whose lastmod moved (or whose stored job is gone).
    const saved = await store.boardJobs(board);
    const due = [...listed]
      .filter(([url, lastmod]) => {
        const r = stored.get(url);
        if (!r?.kind) return true;
        if (r.kind !== "job") return false;
        return (lastmod !== null && lastmod !== r.read_lastmod) || !saved.has(r.job_id ?? "");
      })
      .sort(byLastmod)
      .map(([url]) => url);
    let pages = full ? [] : due.slice(0, opts.maxPages ?? 50);

    const pass: S.Pass = { read: walk.read, listed: walk.listed, kept: [...kept], pages: [], expired: [] };
    const results = new Map<string, Exclude<PageOutcome, { kind: "refused" }>>();
    if (pages.length) {
      const rb = await readRobots(s.host, http, opts.agent ?? "openroles-india-mcp");
      if (rb.status === "refused") return await refuse(rb.why);
      if (rb.status === "unreadable") pages = [];
      else {
        const delay = rb.robots.delay ?? 0;
        // A site asking for a slower pace gets fewer pages a pass, so it takes no longer than one that does not.
        if (delay > 1) pages = pages.slice(0, Math.max(1, Math.floor((opts.maxPages ?? 50) / delay)));
        const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
        let first = true;
        for (const url of pages) {
          if (!robotsAllow(rb.robots, pathOf(url))) {
            stats.pages_disallowed++;
            pass.pages.push({ url, kind: "disallowed", job_id: null, lastmod: listed.get(url) ?? null, valid_through: null });
            continue;
          }
          if (!first && delay > 1) await sleep((delay - 1) * 1000);
          first = false;
          let o: PageOutcome;
          try {
            o = await readSitePage(s.host, url, http, started);
          } catch {
            stats.pages_failed++;
            continue;
          }
          if (o.kind === "refused") return await refuse(o.why);
          stats.pages_read++;
          results.set(url, o);
        }
      }
    }
    stats.pages_waiting += due.length - results.size - pass.pages.length;

    const jobs: Job[] = [];
    const nowIso = started.toISOString();
    for (const [url, o] of results) {
      let kind: S.UrlKind = o.kind;
      const job = o.kind === "job" || o.kind === "expired" ? o.job : null;
      // A test posting is no job; one older than the index keeps (KEEP_DAYS) is never written, so it counts as expired.
      if (job && kind === "job" && junkTitle(job.title)) kind = "not_jobposting";
      if (job && kind === "job" && !inWindow(job.published_at, nowIso, started)) kind = "expired";
      const validThrough = o.kind === "job" || o.kind === "expired" ? o.validThrough : null;
      pass.pages.push({ url, kind, job_id: job?.id ?? null, lastmod: listed.get(url) ?? null, valid_through: validThrough });
      // The list's name, not the page's: it is the one a person curated, as for ATS boards.
      if (kind === "job" && job) jobs.push({ ...job, company: s.name });
    }
    for (const url of listed.keys()) {
      const r = stored.get(url);
      if (results.has(url) || r?.kind !== "job" || !r.job_id) continue;
      if (r.valid_through && Date.parse(r.valid_through) < started.getTime()) {
        pass.expired.push(url);
        continue;
      }
      const j = saved.get(r.job_id);
      if (j) jobs.push(j);
    }

    const sync = await store.syncBoard(board, jobs, listed.size, started);
    await S.savePass(db, s.host, pass, started);
    await S.recordRead(db, s.host, started);
    stats.read++;
    stats.open_jobs += sync.open;
    stats.added += sync.added;
    stats.closed += sync.closed;
    stats.reopened += sync.reopened;
    stats.written += sync.written;
    if (sync.held) stats.held.push(`${s.host} (${sync.held} jobs)`);
  } catch (e) {
    const error = (e as Error).message;
    await store.boardError(board, error, started);
    stats.failed.push({ site: s.host, error });
  }
}
