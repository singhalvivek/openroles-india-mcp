import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { ADAPTERS } from "./ats/index.ts";
import { boardKey, commonBoilerplate } from "./extract.ts";
import { mapLimit, type Http } from "./http.ts";
import { INDEX_VERSION, REFRESH_LOCK, type Kv } from "./kv.ts";
import { inWindow, type Store } from "./store.ts";
import { junkTitle } from "./text.ts";
import { BOARD_ATS_IDS, type Board, type Job } from "./types.ts";

export interface CompanyEntry extends Board {
  india_jobs?: number;
  total_jobs?: number;
  checked?: string;
}

/** The ATS boards in the company list. Career sites are not boards: they are in data/sites.json, read by `npm run sites`. */
export function loadCompanies(path: string): CompanyEntry[] {
  const list = JSON.parse(readFileSync(path, "utf8")) as CompanyEntry[];
  return list.filter((c) => (BOARD_ATS_IDS as readonly string[]).includes(c.ats) && c.slug);
}

export interface RefreshStats {
  boards: number;
  read: number;
  failed: { board: string; error: string }[];
  open_jobs: number;
  added: number;
  closed: number;
  reopened: number;
  /** Jobs dropped for being older than the window the index keeps. */
  pruned: number;
  /** Boards that suddenly listed no India jobs: their jobs stay open until the next read agrees. */
  held: string[];
  /**
   * Boards the ATS says do not exist (moved or deleted). Counted as an empty read, not a failure:
   * their jobs are held once and close when the next read agrees, like any board that empties.
   */
  gone: string[];
  /** Jobs written: new, reopened or changed. Unchanged jobs are left alone. */
  written: number;
  /** Boards not read this time because their system is read less often (readEveryHours) and they were read recently. */
  not_due: number;
  /** The database's size (MB) when the jobs were written, and new jobs not written because it was over the limit. */
  database_mb?: number;
  new_jobs_held_for_space?: number;
  descriptions_fetched: number;
  seconds: number;
  /** Why nothing was read, when another refresh held the lock. */
  note?: string;
}

type Options = {
  concurrency?: number;
  log?: (m: string) => void;
  kv?: Kv;
  /**
   * Above this database size (MB) no new job is written: boards still update and close the jobs
   * they hold, so the index stays true, but it stops growing (the free plan's database is 500 MB).
   * Default MAX_DATABASE_MB; the size is read once per refresh (injectable for tests).
   */
  maxDatabaseMB?: number;
  databaseMB?: () => Promise<number>;
  /**
   * A refresh that starts this soon after the last one started does nothing: two triggers (QStash
   * every 2 hours, and GitHub's own schedule kept as a fallback) must not make two full refreshes
   * back to back. Measured from the last start, so a refresh that runs long never makes the next
   * one on schedule look too soon.
   */
  minGapMinutes?: number;
};
/** A refresh that dies keeps the lock no longer than this; the longest full load so far took 39 minutes. */
const LOCK_SECONDS = 3 * 3600;
/** The free plan's database is 500 MB; new jobs stop at this size, leaving room for updates and the site's other tables. */
export const MAX_DATABASE_MB = 450;

/**
 * Reads every board once and brings the index up to date, in three steps: read every board; work
 * out the paragraphs common to many boards (equal-opportunity and privacy notices), which no job
 * is searched by; then write each board's jobs. Only jobs posted in the window the index keeps
 * (KEEP_DAYS, 30 days) are written, and descriptions are fetched only for those. A board that fails keeps its
 * jobs as they were: only a successful read may close a job.
 * With a Kv (Redis), a refresh first takes the lock lock:refresh and returns at once if another
 * holds it; when done it sets index:version to its finish time, which retires the public site's
 * cached answers, and lets the lock go.
 */
export async function refresh(store: Store, boards: Board[], http: Http, opts: Options = {}): Promise<RefreshStats> {
  const started = store.now();
  if (opts.minGapMinutes) {
    const last = await store.lastRun("refresh");
    const since = last ? (started.getTime() - Date.parse(last.started_at)) / 60_000 : Infinity;
    if (since < opts.minGapMinutes)
      return { ...emptyStats(boards), note: `the last refresh started ${Math.round(since)} minutes ago (under ${opts.minGapMinutes}): nothing read` };
  }
  const kv = opts.kv;
  if (!kv) return readBoards(store, boards, http, opts, started);
  const token = `${started.toISOString()} ${randomUUID()}`;
  if (!(await kv.set(REFRESH_LOCK, token, { ex: LOCK_SECONDS, nx: true }))) {
    const since = (await kv.get(REFRESH_LOCK))?.split(" ")[0];
    return { ...emptyStats(boards), note: `another refresh holds ${REFRESH_LOCK}${since ? ` (since ${since})` : ""}: nothing read` };
  }
  try {
    const stats = await readBoards(store, boards, http, opts, started);
    await kv.set(INDEX_VERSION, (await store.lastRun("refresh"))!.finished_at);
    return stats;
  } finally {
    // Only this refresh's own lock: one that outlived its expiry may belong to another by now.
    if ((await kv.get(REFRESH_LOCK)) === token) await kv.del(REFRESH_LOCK);
  }
}

const emptyStats = (boards: Board[]): RefreshStats => ({
  boards: boards.length,
  read: 0,
  failed: [],
  open_jobs: 0,
  added: 0,
  closed: 0,
  reopened: 0,
  pruned: 0,
  held: [],
  gone: [],
  written: 0,
  not_due: 0,
  descriptions_fetched: 0,
  seconds: 0,
});

async function readBoards(store: Store, boards: Board[], http: Http, opts: Options, started: Date): Promise<RefreshStats> {
  const clock = Date.now();
  const stats = emptyStats(boards);
  const fail = async (b: Board, e: unknown) => {
    const error = (e as Error).message;
    await store.boardError(b, error);
    stats.failed.push({ board: `${b.ats}/${b.slug}`, error });
  };

  const read: { board: Board; jobs: Job[]; total: number; gone?: boolean }[] = [];
  let done = 0;
  const lastRead = await store.readTimes();
  // A board whose system is read less often, read within that time (less half an hour of slack, so
  // a refresh starting a little early does not skip a day), is left as it is.
  const due = (b: Board) => {
    const every = ADAPTERS[b.ats].readEveryHours;
    const at = lastRead.get(`${b.ats}/${b.slug}`);
    return !every || !at || started.getTime() - Date.parse(at) >= (every - 0.5) * 3_600_000;
  };
  const dueBoards = boards.filter(due);
  stats.not_due = boards.length - dueBoards.length;
  await mapLimit(dueBoards, opts.concurrency ?? 6, async (b) => {
    const adapter = ADAPTERS[b.ats];
    try {
      const listing = await adapter.list(b.slug, http);
      if (!listing) {
        read.push({ board: b, jobs: [], total: 0, gone: true });
        return;
      }
      // A job with no posting date counts as first seen now; the store checks it against when it was.
      let jobs: Job[] = listing.jobs.filter((j) => !junkTitle(j.title) && inWindow(j.published_at, started.toISOString(), started));
      if (adapter.complete) {
        // Fetched once: the saved description and the full links read with it are kept.
        const saved = await store.savedJobs(b, jobs.map((j) => j.id));
        jobs = await mapLimit(jobs, 3, async (j) => {
          const prev = saved.get(j.id);
          if (prev?.description) return { ...j, description: prev.description, url: prev.url, apply_url: prev.apply_url };
          stats.descriptions_fetched++;
          return adapter.complete!(j, http).catch(() => j);
        });
      }
      // The list's name, not the board's own: it is the one a person curated ("Careers at KKR" → "KKR").
      // Set after completing, which reads each job afresh with the board's name in it.
      read.push({ board: b, jobs: jobs.map((j) => ({ ...j, company: b.name })), total: listing.total });
    } catch (e) {
      await fail(b, e);
    }
    if (++done % 25 === 0) opts.log?.(`${done}/${boards.length} boards read`);
  });

  // Boards not read this time (failed, or left out of a partial refresh) count with what is stored.
  // While a board is not due (read once a day) the paragraphs common to many boards are left as the
  // last full pass worked them out, which is the one a day when every board is read: working them
  // out now would read that board's descriptions back out of the database on each of the day's
  // other refreshes, and a database on another host bills every byte read out of it.
  if (!stats.not_due) {
    const fresh = new Map(read.map((r) => [boardKey(r.board), r.jobs.map((j) => j.description)]));
    const stored = await store.descriptionsByBoard(new Set(fresh.keys()));
    await store.setCommonText(commonBoilerplate(new Map([...stored, ...fresh])));
  }

  // Space guard: over the limit, a board keeps only the jobs already stored (updated, closed).
  const mb = await (opts.databaseMB ?? (() => store.databaseMB()))();
  stats.database_mb = Math.round(mb);
  const full = mb > (opts.maxDatabaseMB ?? MAX_DATABASE_MB);
  if (full) opts.log?.(`database at ${Math.round(mb)} MB, over ${opts.maxDatabaseMB ?? MAX_DATABASE_MB}: no new jobs written`);
  for (const r of read) {
    try {
      if (full) {
        const stored = await store.storedIds(r.board);
        const known = r.jobs.filter((j) => stored.has(j.id));
        stats.new_jobs_held_for_space = (stats.new_jobs_held_for_space ?? 0) + r.jobs.length - known.length;
        r.jobs = known;
      }
      const s = await store.syncBoard(r.board, r.jobs, r.total, started);
      stats.read++;
      stats.open_jobs += s.open;
      stats.added += s.added;
      stats.closed += s.closed;
      stats.reopened += s.reopened;
      stats.written += s.written;
      if (s.held) stats.held.push(`${r.board.ats}/${r.board.slug} (${s.held} jobs)`);
      if (r.gone) {
        stats.gone.push(`${r.board.ats}/${r.board.slug}`);
        await store.boardError(r.board, "board not found: its jobs close once a second read agrees");
      }
    } catch (e) {
      await fail(r.board, e);
    }
  }
  stats.pruned = await store.prune(started);
  stats.seconds = Math.round((Date.now() - clock) / 1000);
  await store.recordRun("refresh", started, new Date(started.getTime() + (Date.now() - clock)), stats);
  return stats;
}
