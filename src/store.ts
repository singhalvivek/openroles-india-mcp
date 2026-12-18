/**
 * The index, in Postgres: every India job posted in the last 30 days, open or closed, with the
 * fields src/extract.ts works out when a job is saved; each board's company boilerplate, stored
 * once; the company list's read status; and refresh runs. Search queries are in src/search.ts.
 */
import { createHash } from "node:crypto";
import { openDb, type Db, type Row } from "./db.ts";
import {
  boardBoilerplate,
  boardKey,
  boilerTest,
  extract,
  paragraphs,
  RULES_VERSION,
  splitText,
  type Extracted,
  type IsBoiler,
  type Level,
} from "./extract.ts";
import { cityCondition, experienceText, isoOf, MAX_TERMS, placeFilters, search, summary, summaryColumns, terms, type JobSummary, type SearchFilter, type SearchResult } from "./search.ts";
import { DEFAULT_SETTINGS } from "./settings.ts";
import type { AtsId, Board, Job, Workplace } from "./types.ts";

/** Jobs posted (or, where a board gives no date, first seen) longer ago than this are dropped. */
/**
 * Jobs posted (or, with no date, first seen) in the last this many days are kept. 90 until
 * 2026-12-06; 30 since, to make room on the free database for the new sources (searches already
 * covered 30 days by default).
 */
export const KEEP_DAYS = 30;
const DAY = 86_400_000;
export const windowStart = (now: Date) => new Date(now.getTime() - KEEP_DAYS * DAY);
/** Is a job recent enough to keep? A job with no posting date counts from when it was first seen. */
export const inWindow = (publishedAt: string | null, firstSeen: string, now: Date) => Date.parse(publishedAt ?? firstSeen) >= windowStart(now).getTime();

const SCHEMA_VERSION = 1;
/** The board name under which paragraphs common to many boards are kept. */
const COMMON = "*";

const SCHEMA = `
create table if not exists schema_info (version integer not null);
create table if not exists companies (
  ats text not null, slug text not null, name text not null,
  india_jobs integer not null default 0, total_jobs integer not null default 0,
  checked_at timestamptz, error text,
  -- Reads in a row that listed no India jobs while some were open: the first is not trusted.
  empty_reads integer not null default 0,
  primary key (ats, slug));
alter table companies add column if not exists empty_reads integer not null default 0;
create table if not exists jobs (
  id text primary key, ats text not null, slug text not null, company text not null, title text not null,
  location text not null, cities text[] not null, department text, seniority text, salary text,
  -- As the board sent them; the rules read them, so they are kept for reading again.
  board_workplace text, board_employment_type text,
  -- Worked out by the rules (src/extract.ts), each with the rule that produced it.
  workplace text, workplace_source text, employment_type text,
  level text, level_source text, exp_min real, exp_max real, exp_source text,
  roles text[] not null, related_roles text[] not null, tech boolean not null, role_source text,
  skills text[] not null, skills_required text[] not null, skills_nice text[] not null, skills_text text not null,
  has_headings boolean not null,
  published_at timestamptz, first_seen timestamptz not null, last_seen timestamptz not null, closed_at timestamptz,
  url text not null, apply_url text not null,
  -- The posting as read; own_text and requirements leave the company's boilerplate out.
  description text not null, own_text text not null, requirements text not null, preview text not null,
  fold_key text not null, rules_version integer not null,
  -- Searchable words: the whole job for finding matches, weighted title > skills > requirements >
  -- rest, and each part for ranking. Company boilerplate is in none of them.
  doc tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', skills_text), 'B') ||
    setweight(to_tsvector('english', requirements), 'C') || setweight(to_tsvector('english', own_text), 'D')) stored,
  title_tsv tsvector generated always as (to_tsvector('english', title)) stored,
  req_tsv tsvector generated always as (to_tsvector('english', skills_text || ' ' || requirements)) stored,
  own_tsv tsvector generated always as (to_tsvector('english', own_text)) stored);
create index if not exists jobs_board on jobs (ats, slug);
create index if not exists jobs_lower_id on jobs (lower(id));
create index if not exists jobs_search on jobs using gin (doc);
create index if not exists jobs_posted on jobs ((coalesce(published_at, first_seen)));
create index if not exists jobs_first_seen on jobs (first_seen);
create index if not exists jobs_closed on jobs (closed_at);
create index if not exists jobs_cities on jobs using gin (cities);
create index if not exists jobs_roles on jobs using gin (roles);
create index if not exists jobs_related on jobs using gin (related_roles);
create index if not exists jobs_skills on jobs using gin (skills);
-- Each board's boilerplate paragraphs (board "ats/slug"), and those common to many boards (board "*").
create table if not exists company_text (board text not null, paragraph text not null);
create index if not exists company_text_board on company_text (board);
create table if not exists runs (
  id integer generated always as identity primary key, kind text not null,
  started_at timestamptz not null, finished_at timestamptz not null, stats jsonb not null);
-- A job's row is rewritten only when what it is built from changes (its fingerprint), and an open
-- job's last sighting is its board's last successful read.
alter table jobs add column if not exists fingerprint text;
-- Walk-in drives (src/walkin.ts): the label, and the drive's days the posting names.
alter table jobs add column if not exists walk_in boolean not null default false;
alter table jobs add column if not exists walk_in_dates date[] not null default '{}';
alter table companies add column if not exists read_at timestamptz;
-- The public site's settings (maintenance, rate limits, blocked callers; src/settings.ts), changed
-- by \`npm run admin\` and read by the public server once a minute.
create table if not exists settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
-- The career-site reader (src/sites/), between passes: each site's refusals in a row; each sitemap
-- file's validators for conditional requests (and an index's files, for when it answers 304); and
-- each job-page URL its sitemaps list, with what reading the page found (kind: job, not_india,
-- not_jobposting, expired, gone or disallowed; null until read), so a page is read again only when
-- its lastmod moves. The public site never reads these.
create table if not exists sites (
  host text primary key, refusals integer not null default 0, refused_at timestamptz, read_at timestamptz, note text);
create table if not exists site_sitemaps (
  host text not null, url text not null, kind text not null, etag text, last_modified text,
  children text[] not null default '{}', read_at timestamptz not null, primary key (host, url));
create table if not exists site_urls (
  hash text primary key, host text not null, url text not null, sitemap text not null, listed boolean not null,
  lastmod text, read_lastmod text, kind text, job_id text, valid_through timestamptz,
  first_seen timestamptz not null, last_seen timestamptz not null, read_at timestamptz);
create index if not exists site_urls_host on site_urls (host);
-- Row-level security with no policies: a login that does not own the tables (Supabase's web API,
-- for one) reads and writes nothing unless a policy allows it. The owner, which this code uses, is
-- not affected. The website's read-only login gets a select policy from db/web-login.sql.
alter table schema_info enable row level security;
alter table companies enable row level security;
alter table jobs enable row level security;
alter table company_text enable row level security;
alter table runs enable row level security;
alter table settings enable row level security;
alter table sites enable row level security;
alter table site_sitemaps enable row level security;
alter table site_urls enable row level security;
-- Supabase grants its web-API roles access to every new table by default: take it back.
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select from pg_roles where rolname = r) then
      execute format('revoke all on schema_info, companies, jobs, company_text, runs, settings, sites, site_sitemaps, site_urls from %I', r);
      execute format('revoke all on sequence runs_id_seq from %I', r);
    end if;
  end loop;
end $$;
`;

const COLUMNS = [
  "id", "ats", "slug", "company", "title", "location", "cities", "department", "seniority", "salary",
  "board_workplace", "board_employment_type", "workplace", "workplace_source", "employment_type",
  "level", "level_source", "exp_min", "exp_max", "exp_source", "roles", "related_roles", "tech", "role_source",
  "skills", "skills_required", "skills_nice", "skills_text", "has_headings",
  "published_at", "first_seen", "last_seen", "url", "apply_url",
  "description", "own_text", "requirements", "preview", "fold_key", "rules_version", "fingerprint", "walk_in", "walk_in_dates",
] as const;
/** Today's date in India (UTC + 5:30, no daylight saving), YYYY-MM-DD. */
const indiaToday = (now: Date) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const KEEP_ON_UPDATE = new Set(["id", "ats", "slug", "first_seen"]);
const UPSERT_SET = [...COLUMNS.filter((c) => !KEEP_ON_UPDATE.has(c)).map((c) => `${c} = excluded.${c}`), "closed_at = null"].join(", ");
/** Rows per insert: 41 columns each, well under Postgres' 65,535 parameters. */
const CHUNK = 100;

const PREVIEW_CHARS = 240;
/** Bump when how a row is built from a job changes (other than the rules), so every job is written again. */
const ROW_VERSION = 1;

/**
 * What a job's row is built from: the posting as read, the rules version, and which of its
 * paragraphs count as its company's text (the rest is its own text). Equal fingerprints mean equal
 * rows, so the job is not written again. The dates a board sends are just part of the posting:
 * nothing here trusts them to say whether a job changed.
 */
export function fingerprint(j: Job, isBoiler: IsBoiler): string {
  const board = boardKey(j);
  const companyText = paragraphs(j.description).filter((p) => isBoiler(board, p));
  const inputs = [ROW_VERSION, RULES_VERSION, j.company, j.title, j.location, j.cities, j.department, j.seniority, j.salary,
    j.workplace, j.employment_type, j.published_at, j.url, j.apply_url, j.description, companyText];
  return createHash("sha1").update(JSON.stringify(inputs)).digest("base64url");
}
const latest = (...isos: (string | null)[]) => isos.filter((d): d is string => !!d).sort().at(-1) ?? null;
/** A whole number for a LIMIT or OFFSET written into the SQL. */
const int = (v: unknown, dflt: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : dflt);

/** A job as get_job shows it: the posting's own text and its company's text apart, with the fields read from it. */
export interface JobView {
  id: string;
  ats: AtsId;
  slug: string;
  company: string;
  title: string;
  location: string;
  cities: string[];
  workplace: Workplace | null;
  employment_type: string | null;
  department: string | null;
  level: Level | null;
  experience: string | null;
  experience_min: number | null;
  experience_max: number | null;
  roles: string[];
  skills: { required: string[]; nice_to_have: string[]; mentioned: string[] };
  salary: string | null;
  published_at: string | null;
  first_seen: string | null;
  last_seen: string | null;
  closed_at: string | null;
  url: string;
  apply_url: string;
  /** The job's own text, in the posting's order. */
  text: string;
  /** Paragraphs the company repeats across its postings ("About us", benefits, notices). */
  company_text: string;
  /** A walk-in drive: the days it names, and whether the last is behind us (India time). Null for any other job. */
  walk_in: { dates: string[]; passed: boolean } | null;
}

export interface CompanySummary {
  ats: AtsId;
  slug: string;
  name: string;
  open_jobs: number;
  latest_posted: string | null;
  checked_at: string | null;
  error: string | null;
}

export interface SyncResult {
  added: number;
  reopened: number;
  closed: number;
  open: number;
  /** Open jobs kept open because the board suddenly listed none: closed only if the next read agrees. */
  held: number;
  /** Jobs written: new, reopened, or changed in what their row is built from. The rest are left alone. */
  written: number;
}

function jobOf(r: Row): Job {
  return {
    id: String(r.id),
    ats: r.ats as AtsId,
    slug: String(r.slug),
    company: String(r.company),
    title: String(r.title),
    location: String(r.location),
    cities: (r.cities as string[]) ?? [],
    remote: r.workplace === "remote",
    workplace: (r.board_workplace as Workplace | null) ?? null,
    employment_type: (r.board_employment_type as string | null) ?? null,
    department: (r.department as string | null) ?? null,
    seniority: (r.seniority as string | null) ?? null,
    experience_min: (r.exp_min as number | null) ?? null,
    experience_max: (r.exp_max as number | null) ?? null,
    salary: (r.salary as string | null) ?? null,
    published_at: isoOf(r.published_at),
    url: String(r.url),
    apply_url: String(r.apply_url),
    description: String(r.description),
  };
}

export class Store {
  #common: Set<string> | null = null;

  private constructor(
    readonly db: Db,
    /** The clock every default "now" comes from; tests and the eval fix it. */
    readonly now: () => Date,
    /**
     * Whether the jobs table has the walk-in columns yet. The public server reads without
     * migrating, so between a release that adds them and the next refresh (which adds them) it
     * reads them as absent instead of failing.
     */
    readonly walkIn = true,
  ) {}

  /**
   * A Postgres URL, a PGlite folder, or ":memory:". migrate (default true) brings the schema up to
   * date; false runs no schema statements at all, only checks the version: the public server's
   * login can read and nothing more. poolMax: see openDb.
   */
  static async open(target: string, opts: { now?: () => Date; migrate?: boolean; poolMax?: number } = {}): Promise<Store> {
    const db = await openDb(target, { poolMax: opts.poolMax });
    try {
      const [t] = await db.query(`select to_regclass('public.schema_info') as info, to_regclass('public.jobs') as jobs`);
      if (t?.jobs && !t.info)
        throw new Error("this database already has a jobs table from another schema (the prototype's?): use an empty database, or drop its tables first");
      if (opts.migrate ?? true) {
        await db.exec(SCHEMA);
        const [v] = await db.query<{ version: number }>(`select version from schema_info`);
        if (!v) await db.query(`insert into schema_info (version) values ($1)`, [SCHEMA_VERSION]);
        else if (v.version !== SCHEMA_VERSION) throw new Error(`database schema version ${v.version}, this code needs ${SCHEMA_VERSION}`);
        // The default settings, as rows to edit; rows already there are kept.
        const rows = Object.entries(DEFAULT_SETTINGS);
        await db.query(
          `insert into settings (key, value) values ${rows.map((_, i) => `($${2 * i + 1}, $${2 * i + 2}::jsonb)`).join(", ")} on conflict (key) do nothing`,
          rows.flatMap(([k, v]) => [k, JSON.stringify(v)]),
        );
      } else {
        const [v] = t?.info ? await db.query<{ version: number }>(`select version from schema_info`) : [];
        if (!v) throw new Error("this database has no schema yet: run `npm run refresh` with the owner login first");
        if (v.version !== SCHEMA_VERSION) throw new Error(`database schema version ${v.version}, this code needs ${SCHEMA_VERSION}`);
      }
    } catch (e) {
      await db.close();
      throw e;
    }
    const [w] = await db.query(
      `select exists (select from information_schema.columns where table_schema = 'public' and table_name = 'jobs' and column_name = 'walk_in_dates') as yes`,
    );
    return new Store(db, opts.now ?? (() => new Date()), w?.yes === true);
  }

  // ---------- boilerplate ----------

  /** Paragraphs common to many boards (equal-opportunity and privacy notices), as last worked out. */
  private async common(db: Db = this.db): Promise<Set<string>> {
    if (!this.#common) this.#common = new Set((await db.query(`select paragraph from company_text where board = $1`, [COMMON])).map((r) => String(r.paragraph)));
    return this.#common;
  }

  /** Replaces the paragraphs common to many boards; boards synced from now on are read with them. */
  async setCommonText(paragraphs: Set<string>) {
    const now = await this.common();
    if (now.size === paragraphs.size && [...paragraphs].every((p) => now.has(p))) return;
    await this.db.tx(async (db) => {
      await db.query(`delete from company_text where board = $1`, [COMMON]);
      await insertText(db, COMMON, [...paragraphs]);
    });
    this.#common = new Set(paragraphs);
  }

  /** The boilerplate test for one board, from what is stored. */
  private async boilerFor(board: string, db: Db = this.db): Promise<IsBoiler> {
    const own = new Set((await db.query(`select paragraph from company_text where board = $1`, [board])).map((r) => String(r.paragraph)));
    return boilerTest(new Map([[board, own]]), await this.common(db));
  }

  /**
   * Descriptions of open jobs in the window, by board, leaving out the boards named. The leaving
   * out is done by the database, so those boards' descriptions are never sent.
   */
  async descriptionsByBoard(except: Set<string> = new Set()): Promise<Map<string, string[]>> {
    const rows = await this.db.query(
      `select ats || '/' || slug as board, description from jobs
       where closed_at is null and coalesce(published_at, first_seen) >= $1::timestamptz and not ((ats || '/' || slug) = any($2::text[]))`,
      [windowStart(this.now()).toISOString(), [...except]],
    );
    const out = new Map<string, string[]>();
    for (const r of rows) {
      const b = String(r.board);
      const list = out.get(b);
      if (list) list.push(String(r.description));
      else out.set(b, [String(r.description)]);
    }
    return out;
  }

  // ---------- writing ----------

  private row(j: Job, x: Extracted, preview: string, firstSeen: string, now: string, print: string): unknown[] {
    const v: Record<(typeof COLUMNS)[number], unknown> = {
      id: j.id,
      ats: j.ats,
      slug: j.slug,
      company: j.company,
      title: j.title,
      location: j.location,
      cities: j.cities,
      department: j.department,
      seniority: j.seniority,
      salary: j.salary,
      board_workplace: j.workplace,
      board_employment_type: j.employment_type,
      workplace: x.workplace,
      workplace_source: x.workplace_source,
      employment_type: x.employment_type,
      level: x.level,
      level_source: x.level_source,
      exp_min: x.exp_min,
      exp_max: x.exp_max,
      exp_source: x.exp_source,
      roles: x.roles,
      related_roles: x.related_roles,
      tech: x.tech,
      role_source: x.role_source,
      skills: x.skills,
      skills_required: x.skills_required,
      skills_nice: x.skills_nice,
      skills_text: x.skills.join(" "),
      has_headings: x.has_headings,
      published_at: j.published_at,
      first_seen: firstSeen,
      last_seen: now,
      url: j.url,
      apply_url: j.apply_url,
      description: j.description,
      own_text: x.own_text,
      requirements: x.requirements,
      preview,
      fold_key: x.fold_key,
      rules_version: x.rules_version,
      fingerprint: print,
      walk_in: x.walk_in,
      walk_in_dates: x.walk_in_dates,
    };
    return COLUMNS.map((c) => v[c] ?? null);
  }

  private async upsert(db: Db, rows: unknown[][]) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const params: unknown[] = [];
      const values = chunk.map((r) => `(${r.map((v) => (params.push(v), `$${params.length}`)).join(",")})`);
      await db.query(`insert into jobs (${COLUMNS.join(",")}) values ${values.join(",")} on conflict (id) do update set ${UPSERT_SET}`, params);
    }
  }

  private prepare(j: Job, isBoiler: IsBoiler, firstSeen: string, now: string, print = fingerprint(j, isBoiler)): unknown[] {
    const x = extract(j, isBoiler);
    const preview = splitText(boardKey(j), j.description, isBoiler).text.slice(0, PREVIEW_CHARS);
    return this.row(j, x, preview, firstSeen, now, print);
  }

  /**
   * A board's India jobs as just read: new ones are added, reopened ones and ones whose posting (or
   * reading of it) changed are rewritten, unchanged ones are left alone, and open ones no longer
   * listed are closed. Jobs older than the window are dropped.
   * The board's boilerplate is worked out from these jobs. Call only after a successful read.
   * A board with open jobs that suddenly lists none is not believed the first time (a feed can
   * glitch): its jobs stay open, and close only if the next read lists none either.
   */
  async syncBoard(board: Board, listed: Job[], total: number, now: Date = this.now()): Promise<SyncResult> {
    const key = boardKey(board);
    const nowIso = now.toISOString();
    const jobs = onePerId(listed);
    const result = await this.db.tx(async (db) => {
      // Not the descriptions: they are the bulk of the database, and a database on another host
      // (Supabase) bills every byte read out of it. Only the jobs listed without one need theirs.
      const prev = new Map(
        (await db.query(`select id, closed_at, first_seen, published_at, fingerprint from jobs where ats = $1 and slug = $2`, [board.ats, board.slug])).map((r) => [String(r.id), r]),
      );
      const firstSeen = (j: Job) => isoOf(prev.get(j.id)?.first_seen) ?? nowIso;
      // A job listed without its description (not fetched this time) keeps the one saved.
      const bare = jobs.filter((j) => !j.description && prev.has(j.id)).map((j) => j.id);
      const savedText = new Map<string, string>(
        bare.length
          ? (await db.query(`select id, description from jobs where ats = $1 and slug = $2 and id = any($3::text[])`, [board.ats, board.slug, bare])).map((r) => [String(r.id), String(r.description)] as const)
          : [],
      );
      const kept = jobs
        .filter((j) => inWindow(j.published_at, firstSeen(j), now))
        .map((j) => ({ ...j, description: j.description || (savedText.get(j.id) ?? "") }));
      const openBefore = [...prev.values()].filter((r) => !r.closed_at && inWindow(isoOf(r.published_at), isoOf(r.first_seen)!, now)).length;
      if (!kept.length && openBefore > 0) {
        const [c] = await db.query(`select empty_reads from companies where ats = $1 and slug = $2`, [board.ats, board.slug]);
        if (Number(c?.empty_reads ?? 0) < 1) {
          await db.query(`update companies set empty_reads = empty_reads + 1, checked_at = $3::timestamptz where ats = $1 and slug = $2`, [board.ats, board.slug, nowIso]);
          return { added: 0, reopened: 0, closed: 0, open: openBefore, held: openBefore, written: 0 };
        }
      }
      const own = boardBoilerplate(kept.map((j) => j.description));
      const isBoiler = boilerTest(new Map([[key, own]]), await this.common(db));
      const prints = new Map(kept.map((j) => [j.id, fingerprint(j, isBoiler)]));
      const changed = kept.filter((j) => {
        const p = prev.get(j.id);
        return !p || p.closed_at || p.fingerprint !== prints.get(j.id);
      });
      await this.upsert(
        db,
        changed.map((j) => this.prepare(j, isBoiler, firstSeen(j), nowIso, prints.get(j.id))),
      );
      await db.query(`delete from jobs where ats = $1 and slug = $2 and coalesce(published_at, first_seen) < $3::timestamptz`, [
        board.ats,
        board.slug,
        windowStart(now).toISOString(),
      ]);
      const closed = await db.query(
        `update jobs set closed_at = $3::timestamptz where ats = $1 and slug = $2 and closed_at is null and not (id = any($4::text[])) returning id`,
        [board.ats, board.slug, nowIso, kept.map((j) => j.id)],
      );
      const storedText = new Set((await db.query(`select paragraph from company_text where board = $1`, [key])).map((r) => String(r.paragraph)));
      if (storedText.size !== own.size || [...own].some((p) => !storedText.has(p))) {
        await db.query(`delete from company_text where board = $1`, [key]);
        await insertText(db, key, [...own]);
      }
      await db.query(
        `insert into companies (ats, slug, name, india_jobs, total_jobs, checked_at, read_at, error) values ($1, $2, $3, $4, $5, $6, $6, null)
         on conflict (ats, slug) do update set name = excluded.name, india_jobs = excluded.india_jobs, total_jobs = excluded.total_jobs,
           checked_at = excluded.checked_at, read_at = excluded.read_at, error = null, empty_reads = 0`,
        [board.ats, board.slug, board.name, kept.length, total, nowIso],
      );
      return {
        added: kept.filter((j) => !prev.has(j.id)).length,
        reopened: kept.filter((j) => prev.get(j.id)?.closed_at).length,
        closed: closed.length,
        open: kept.length,
        held: 0,
        written: changed.length,
      };
    });
    return result;
  }

  /** The database's size in MB (what the free plan's limit counts). */
  async databaseMB(): Promise<number> {
    const [r] = await this.db.query(`select pg_database_size(current_database()) as n`);
    return Number(r?.n ?? 0) / 1_048_576;
  }

  /** When each board was last read successfully, by "ats/slug". */
  async readTimes(): Promise<Map<string, string>> {
    const rows = await this.db.query(`select ats, slug, read_at from companies where read_at is not null`);
    return new Map(rows.map((r) => [`${r.ats}/${r.slug}`, isoOf(r.read_at)!]));
  }

  /** A board that could not be read keeps its jobs as they were. */
  async boardError(board: Board, error: string, now: Date = this.now()) {
    await this.db.query(
      `insert into companies (ats, slug, name, checked_at, error) values ($1, $2, $3, $4, $5)
       on conflict (ats, slug) do update set checked_at = excluded.checked_at, error = excluded.error`,
      [board.ats, board.slug, board.name, now.toISOString(), error],
    );
  }

  /** Saves one job read live, without touching the rest of its board. */
  async saveJob(j: Job, now: Date = this.now()) {
    const nowIso = now.toISOString();
    await this.db.tx(async (db) => {
      const [prev] = await db.query(`select description, first_seen from jobs where id = $1`, [j.id]);
      const job = { ...j, description: j.description || String(prev?.description ?? "") };
      await this.upsert(db, [this.prepare(job, await this.boilerFor(boardKey(j), db), isoOf(prev?.first_seen) ?? nowIso, nowIso)]);
    });
  }

  /** Drops every job older than the window, open or closed, from boards still listed or not. */
  async prune(now: Date = this.now()): Promise<number> {
    const rows = await this.db.query(`delete from jobs where coalesce(published_at, first_seen) < $1::timestamptz returning id`, [windowStart(now).toISOString()]);
    return rows.length;
  }

  async closeJob(id: string, now: Date = this.now()) {
    await this.db.query(`update jobs set closed_at = $2::timestamptz where lower(id) = lower($1) and closed_at is null`, [id, now.toISOString()]);
  }

  /** Closes every open job of a board no longer read (a career site that refused us): returns how many. */
  async closeBoard(board: Board, now: Date = this.now()): Promise<number> {
    const rows = await this.db.query(`update jobs set closed_at = $3::timestamptz where ats = $1 and slug = $2 and closed_at is null returning id`, [
      board.ats,
      board.slug,
      now.toISOString(),
    ]);
    return rows.length;
  }

  // ---------- reading ----------

  /**
   * What a refresh reuses rather than fetching again: each saved job's description and full links.
   * Only the jobs named (the ones the board lists now): the rest of the board's rows are not read out.
   */
  async savedJobs(board: Board, ids: string[]): Promise<Map<string, { description: string; url: string; apply_url: string }>> {
    if (!ids.length) return new Map();
    const rows = await this.db.query(`select id, description, url, apply_url from jobs where ats = $1 and slug = $2 and id = any($3::text[])`, [board.ats, board.slug, ids]);
    return new Map(rows.map((r) => [String(r.id), { description: String(r.description), url: String(r.url), apply_url: String(r.apply_url) }]));
  }

  /** The ids of a board's stored jobs, open or closed. */
  async storedIds(board: Board): Promise<Set<string>> {
    const rows = await this.db.query(`select id from jobs where ats = $1 and slug = $2`, [board.ats, board.slug]);
    return new Set(rows.map((r) => String(r.id)));
  }

  /**
   * A board's stored jobs, open or closed, as the jobs they were read as. The career-site reader
   * reads a page once, so a site's current jobs are mostly these, passed back to syncBoard with the
   * few pages read this time; read back like this, an unchanged job keeps its fingerprint.
   * Only the columns a Job is made of: not the search columns (word lists, the generated text
   * vectors, the preview), which a read over the network would bill for and nothing here uses.
   */
  async boardJobs(board: Board): Promise<Map<string, Job>> {
    const rows = await this.db.query(
      `select id, ats, slug, company, title, location, cities, workplace, board_workplace, board_employment_type, department, seniority,
        exp_min, exp_max, salary, published_at, url, apply_url, description from jobs where ats = $1 and slug = $2`,
      [board.ats, board.slug],
    );
    return new Map(rows.map((r) => [String(r.id), jobOf(r)]));
  }

  /** One stored job as get_job shows it; ids match case-insensitively. */
  async job(id: string): Promise<JobView | null> {
    const [r] = await this.db.query(
      `select j.*, c.read_at from jobs j left join companies c on c.ats = j.ats and c.slug = j.slug where lower(j.id) = lower($1)`,
      [id],
    );
    if (!r) return null;
    // An open job was listed at its board's last successful read, written or not.
    const lastSeen = r.closed_at ? isoOf(r.last_seen) : latest(isoOf(r.last_seen), isoOf(r.read_at));
    return this.view(jobOf(r), { first_seen: isoOf(r.first_seen), last_seen: lastSeen, closed_at: isoOf(r.closed_at) });
  }

  /** A job (stored or read live) as get_job shows it, read with its board's stored boilerplate. */
  async view(j: Job, seen: { first_seen: string | null; last_seen: string | null; closed_at: string | null } = { first_seen: null, last_seen: null, closed_at: null }): Promise<JobView> {
    const isBoiler = await this.boilerFor(boardKey(j));
    const x = extract(j, isBoiler);
    const split = splitText(boardKey(j), j.description, isBoiler);
    return {
      id: j.id,
      ats: j.ats,
      slug: j.slug,
      company: j.company,
      title: j.title,
      location: j.location,
      cities: j.cities,
      workplace: x.workplace,
      employment_type: x.employment_type,
      department: j.department,
      level: x.level,
      experience: experienceText(x.exp_min, x.exp_max),
      experience_min: x.exp_min,
      experience_max: x.exp_max,
      roles: x.roles,
      skills: {
        required: x.skills_required,
        nice_to_have: x.skills_nice,
        mentioned: x.skills.filter((s) => !x.skills_required.includes(s) && !x.skills_nice.includes(s)),
      },
      salary: j.salary,
      published_at: j.published_at,
      ...seen,
      url: j.url,
      apply_url: j.apply_url,
      text: split.text,
      company_text: split.company_text,
      walk_in: x.walk_in ? { dates: x.walk_in_dates, passed: x.walk_in_dates.length > 0 && x.walk_in_dates.at(-1)! < indiaToday(this.now()) } : null,
    };
  }

  search(f: SearchFilter): Promise<SearchResult> {
    return search(this.db, f, this.now(), { walkIn: this.walkIn });
  }

  /** Is any job open? A cheap check (one indexed row) before answering from the index. */
  async hasOpenJobs(): Promise<boolean> {
    const [r] = await this.db.query(`select exists (select 1 from jobs where closed_at is null) as yes`);
    return r?.yes === true;
  }

  /** Jobs first seen, and jobs closed, since a moment, optionally narrowed like a search (every word must appear). */
  async since(sinceIso: string, f: { query?: string; city?: string | string[]; company?: string; remote?: boolean; limit?: number }) {
    const params: unknown[] = [];
    const p = (v: unknown) => (params.push(v), `$${params.length}`);
    const where = placeFilters(f, p).where;
    const ts = terms(f.query).slice(0, MAX_TERMS);
    if (ts.length) where.push(`doc @@ (${ts.map((t) => `phraseto_tsquery('english', ${p(t)}::text)`).join(" && ")})`);
    const since = `${p(sinceIso)}::timestamptz`;
    const limit = f.limit ?? 50;
    const run = async (extra: string, order: string) => {
      const cond = [...where, extra].join(" and ");
      const [c] = await this.db.query(`select count(*) as n from jobs where ${cond}`, params);
      const rows = await this.db.query(`select ${summaryColumns(this.walkIn, this.now())} from jobs where ${cond} order by ${order} desc, id limit ${int(limit, 50)}`, params);
      return { count: Number(c?.n ?? 0), jobs: rows.map(summary) };
    };
    return {
      new: await run(`closed_at is null and first_seen >= ${since}`, "first_seen"),
      closed: await run(`closed_at >= ${since}`, "closed_at"),
    };
  }

  async companies(f: { query?: string; city?: string | string[]; ats?: AtsId; min_open_jobs?: number; limit?: number; offset?: number } = {}): Promise<{
    total: number;
    companies: CompanySummary[];
  }> {
    const params: unknown[] = [];
    const p = (v: unknown) => (params.push(v), `$${params.length}`);
    const jobCond = ["j.closed_at is null"];
    const city = cityCondition(f.city, p, "j.").cond;
    if (city) jobCond.push(city);
    const where: string[] = [];
    if (f.query) where.push(`(c.name ilike ${p(`%${f.query.trim()}%`)}::text or c.slug ilike ${p(`%${f.query.trim().toLowerCase()}%`)}::text)`);
    if (f.ats) where.push(`c.ats = ${p(f.ats)}::text`);
    const min = p(f.min_open_jobs ?? 1);
    const base = `select c.ats, c.slug, c.name, c.checked_at, c.error, count(j.id) as open_jobs, max(coalesce(j.published_at, j.first_seen)) as latest_posted
      from companies c left join jobs j on j.ats = c.ats and j.slug = c.slug and ${jobCond.join(" and ")}
      ${where.length ? `where ${where.join(" and ")}` : ""} group by c.ats, c.slug having count(j.id) >= ${min}::int`;
    const [t] = await this.db.query(`select count(*) as n from (${base}) x`, params);
    const rows = await this.db.query(`${base} order by open_jobs desc, c.name limit ${int(f.limit, 50)} offset ${int(f.offset, 0)}`, params);
    return {
      total: Number(t?.n ?? 0),
      companies: rows.map((r) => ({
        ats: r.ats as AtsId,
        slug: String(r.slug),
        name: String(r.name),
        open_jobs: Number(r.open_jobs),
        latest_posted: isoOf(r.latest_posted),
        checked_at: isoOf(r.checked_at),
        error: (r.error as string | null) ?? null,
      })),
    };
  }

  /** Index boards by name, for find_company. */
  async boardsNamed(name: string): Promise<CompanySummary[]> {
    return (await this.companies({ query: name, min_open_jobs: 0, limit: 20 })).companies;
  }

  async recordRun(kind: string, started: Date, finished: Date, stats: unknown) {
    await this.db.query(`insert into runs (kind, started_at, finished_at, stats) values ($1, $2, $3, $4)`, [
      kind,
      started.toISOString(),
      finished.toISOString(),
      JSON.stringify(stats),
    ]);
  }

  async lastRun(kind: string): Promise<{ started_at: string; finished_at: string; stats: unknown } | null> {
    const [r] = await this.db.query(`select * from runs where kind = $1 order by id desc limit 1`, [kind]);
    return r ? { started_at: isoOf(r.started_at)!, finished_at: isoOf(r.finished_at)!, stats: r.stats } : null;
  }

  async status() {
    const week = new Date(this.now().getTime() - 7 * DAY).toISOString();
    const [s] = await this.db.query(
      `select (select count(*) from companies) as companies,
        (select count(*) from (select distinct ats, slug from jobs where closed_at is null) x) as companies_hiring,
        count(*) filter (where closed_at is null) as open_jobs,
        count(*) filter (where closed_at is null and coalesce(published_at, first_seen) >= $1::timestamptz) as posted_last_7_days,
        count(*) filter (where closed_at is null and workplace = 'remote') as remote_jobs,
        count(*) filter (where closed_at is not null) as closed_jobs,
        (select count(*) from companies where error is not null) as boards_failing
       from jobs`,
      [week],
    );
    const byAts = await this.db.query(`select ats, count(*) as open_jobs from jobs where closed_at is null group by ats order by open_jobs desc, ats`);
    const last = await this.lastRun("refresh");
    const n = (k: string) => Number(s?.[k] ?? 0);
    return {
      companies: n("companies"),
      companies_hiring: n("companies_hiring"),
      open_jobs: n("open_jobs"),
      posted_last_7_days: n("posted_last_7_days"),
      remote_jobs: n("remote_jobs"),
      closed_jobs: n("closed_jobs"),
      boards_failing: n("boards_failing"),
      by_ats: byAts.map((r) => ({ ats: String(r.ats), open_jobs: Number(r.open_jobs) })),
      last_refresh: last ? last.finished_at : null,
      kept_days: KEEP_DAYS,
    };
  }

  /** Open jobs per canonical city, most first. */
  async cityCounts(limit = 15): Promise<{ city: string; open_jobs: number }[]> {
    const rows = await this.db.query(
      `select c as city, count(*) as n from jobs, unnest(cities) c where closed_at is null group by c order by n desc, c limit $1`,
      [limit],
    );
    return rows.map((r) => ({ city: String(r.city), open_jobs: Number(r.n) }));
  }

  close() {
    return this.db.close();
  }
}

/**
 * One job per id. A feed can list a job more than once (Workable lists some once per location,
 * found 2026-12-02 on 19 boards), and one insert cannot write a row twice: the copies' places are
 * merged into the first.
 */
export function onePerId(jobs: Job[]): Job[] {
  const byId = new Map<string, Job>();
  for (const j of jobs) {
    const p = byId.get(j.id);
    byId.set(
      j.id,
      p
        ? {
            ...p,
            cities: [...new Set([...p.cities, ...j.cities])],
            location: p.location.split("; ").includes(j.location) ? p.location : `${p.location}; ${j.location}`,
            remote: p.remote || j.remote,
            description: p.description || j.description,
          }
        : j,
    );
  }
  return [...byId.values()];
}

async function insertText(db: Db, board: string, paragraphs: string[]) {
  for (let i = 0; i < paragraphs.length; i += 500) {
    const chunk = paragraphs.slice(i, i + 500);
    await db.query(`insert into company_text (board, paragraph) values ${chunk.map((_, k) => `($1, $${k + 2})`).join(",")}`, [board, ...chunk]);
  }
}

export type { JobSummary, SearchFilter, SearchResult };
