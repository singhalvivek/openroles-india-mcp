/**
 * What the career-site reader remembers between passes (tables sites, site_sitemaps and site_urls
 * in src/store.ts): each site's refusals in a row, each sitemap file's validators, and each job-page
 * URL with what reading it found. A page is read once; after that its row answers for it.
 */
import { createHash } from "node:crypto";
import type { Db } from "../db.ts";
import { isoOf } from "../search.ts";
import type { SitemapEntry, Validators } from "./sitemap.ts";

/** Pages found to be no job in India (outside India, without JobPosting, expired, gone, disallowed) are forgotten after this long, so read once more if still listed; so are URLs gone from their sitemaps. */
export const FORGET_DAYS = 180;
const DAY = 86_400_000;
/** URL rows per insert: 6 parameters each. */
const CHUNK = 500;

export const urlHash = (url: string) => createHash("sha1").update(url).digest("base64url");

/** What a page was found to be. "expired" also covers a job older than the index keeps; "disallowed" is a page robots.txt forbids, never read. */
export type UrlKind = "job" | "not_india" | "not_jobposting" | "expired" | "gone" | "disallowed";

export interface UrlRow {
  url: string;
  /** The sitemap file that last listed it. */
  sitemap: string;
  /** Listed by that file at its last read. */
  listed: boolean;
  lastmod: string | null;
  /** lastmod when the page was last read: a page is read again only when its lastmod moves from this. */
  read_lastmod: string | null;
  /** What reading the page found; null until it is read. */
  kind: UrlKind | null;
  job_id: string | null;
  valid_through: string | null;
}

export interface StoredSitemap extends Validators {
  kind: "index" | "urlset";
  /** An index's files, for when it answers 304. */
  children: string[];
}

/** Refusals in a row: a site at 3 is not read again. */
export async function refusals(db: Db, host: string): Promise<number> {
  const [r] = await db.query(`select refusals from sites where host = $1`, [host]);
  return Number(r?.refusals ?? 0);
}

/** Counts one more refusal in a row; returns how many there are now. */
export async function recordRefusal(db: Db, host: string, why: string, now: Date): Promise<number> {
  const [r] = await db.query(
    `insert into sites (host, refusals, refused_at, note) values ($1, 1, $2, $3)
     on conflict (host) do update set refusals = sites.refusals + 1, refused_at = excluded.refused_at, note = excluded.note returning refusals`,
    [host, now.toISOString(), why],
  );
  return Number(r?.refusals ?? 1);
}

/** A pass that read the site: its refusals in a row start again from none. */
export async function recordRead(db: Db, host: string, now: Date) {
  await db.query(
    `insert into sites (host, refusals, read_at) values ($1, 0, $2) on conflict (host) do update set refusals = 0, read_at = excluded.read_at, note = null`,
    [host, now.toISOString()],
  );
}

export async function storedSitemaps(db: Db, host: string): Promise<Map<string, StoredSitemap>> {
  const rows = await db.query(`select url, kind, etag, last_modified, children from site_sitemaps where host = $1`, [host]);
  return new Map(
    rows.map((r) => [
      String(r.url),
      {
        kind: r.kind === "index" ? "index" : "urlset",
        etag: (r.etag as string | null) ?? null,
        last_modified: (r.last_modified as string | null) ?? null,
        children: (r.children as string[]) ?? [],
      },
    ]),
  );
}

export async function storedUrls(db: Db, host: string): Promise<Map<string, UrlRow>> {
  const rows = await db.query(`select url, sitemap, listed, lastmod, read_lastmod, kind, job_id, valid_through from site_urls where host = $1`, [host]);
  return new Map(
    rows.map((r) => [
      String(r.url),
      {
        url: String(r.url),
        sitemap: String(r.sitemap),
        listed: r.listed === true,
        lastmod: (r.lastmod as string | null) ?? null,
        read_lastmod: (r.read_lastmod as string | null) ?? null,
        kind: (r.kind as UrlKind | null) ?? null,
        job_id: (r.job_id as string | null) ?? null,
        valid_through: isoOf(r.valid_through),
      },
    ]),
  );
}

/** Forgets pages read long ago that were not jobs (so they are read once more if still listed), and URLs long gone from their sitemaps. */
export async function forget(db: Db, now: Date): Promise<number> {
  const before = new Date(now.getTime() - FORGET_DAYS * DAY).toISOString();
  const rows = await db.query(
    `delete from site_urls where (kind is not null and kind <> 'job' and read_at < $1::timestamptz) or (not listed and last_seen < $1::timestamptz) returning hash`,
    [before],
  );
  await db.query(`delete from site_sitemaps where read_at < $1::timestamptz`, [before]);
  return rows.length;
}

/** One pass over a site, to remember. */
export interface Pass {
  /** Sitemap files that answered 200, with what they said. */
  read: { url: string; kind: "index" | "urlset"; validators: Validators; children: string[] }[];
  /** The job-page URLs each urlset file read this time lists (those matching the site's job pattern). */
  listed: Map<string, SitemapEntry[]>;
  /** Files whose stored URLs stand for this pass: they answered 304, or were not reached. */
  kept: string[];
  /** Pages read, and what they were found to be. */
  pages: { url: string; kind: UrlKind; job_id: string | null; lastmod: string | null; valid_through: string | null }[];
  /** Stored jobs found past their validThrough without reading their pages. */
  expired: string[];
}

/** Writes what one pass over a site learnt, in one transaction. */
export async function savePass(db: Db, host: string, p: Pass, now: Date) {
  const at = now.toISOString();
  await db.tx(async (t) => {
    for (const s of p.read) {
      await t.query(
        `insert into site_sitemaps (host, url, kind, etag, last_modified, children, read_at) values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (host, url) do update set kind = excluded.kind, etag = excluded.etag, last_modified = excluded.last_modified,
           children = excluded.children, read_at = excluded.read_at`,
        [host, s.url, s.kind, s.validators.etag, s.validators.last_modified, s.children, at],
      );
    }
    if (p.kept.length) {
      await t.query(`update site_sitemaps set read_at = $3 where host = $1 and url = any($2::text[])`, [host, p.kept, at]);
      await t.query(`update site_urls set last_seen = $3 where host = $1 and listed and sitemap = any($2::text[])`, [host, p.kept, at]);
    }
    // One row per URL, though two files may list it: the last file read keeps it.
    const byUrl = new Map<string, { sitemap: string; lastmod: string | null }>();
    for (const [file, entries] of p.listed) for (const e of entries) byUrl.set(e.loc, { sitemap: file, lastmod: e.lastmod });
    const rows = [...byUrl];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const params: unknown[] = [];
      const values = rows.slice(i, i + CHUNK).map(([url, e]) => {
        params.push(urlHash(url), host, url, e.sitemap, e.lastmod, at);
        const n = params.length;
        return `($${n - 5}, $${n - 4}, $${n - 3}, $${n - 2}, true, $${n - 1}, $${n}::timestamptz, $${n}::timestamptz)`;
      });
      await t.query(
        `insert into site_urls (hash, host, url, sitemap, listed, lastmod, first_seen, last_seen) values ${values.join(", ")}
         on conflict (hash) do update set sitemap = excluded.sitemap, listed = true, lastmod = excluded.lastmod, last_seen = excluded.last_seen`,
        params,
      );
    }
    for (const [file, entries] of p.listed) {
      await t.query(`update site_urls set listed = false where host = $1 and sitemap = $2 and listed and not (url = any($3::text[]))`, [
        host,
        file,
        entries.map((e) => e.loc),
      ]);
    }
    for (const g of p.pages) {
      await t.query(
        `update site_urls set kind = $2, job_id = $3, read_lastmod = $4, valid_through = $5::timestamptz, read_at = $6::timestamptz where hash = $1`,
        [urlHash(g.url), g.kind, g.job_id, g.lastmod, g.valid_through, at],
      );
    }
    if (p.expired.length) await t.query(`update site_urls set kind = 'expired', read_at = $2::timestamptz where hash = any($1::text[])`, [p.expired.map(urlHash), at]);
  });
}
