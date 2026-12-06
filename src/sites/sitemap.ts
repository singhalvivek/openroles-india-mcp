/**
 * Sitemaps (sitemaps.org) and robots.txt, as the career-site reader uses them: a sitemap is read
 * with a conditional request, so an unchanged one costs a 304 and no body; robots.txt says which
 * pages may be read at all.
 */
import { gunzipSync } from "node:zlib";
import { xmlAll, xmlOne } from "../ats/common.ts";
import { refusalOf } from "../ats/site.ts";
import { HttpError, isGzip, type Http, type HttpResult } from "../http.ts";

export interface SitemapEntry {
  loc: string;
  lastmod: string | null;
}

/** A sitemap file: an index of other sitemap files, or a set of page URLs. */
export interface Sitemap {
  kind: "index" | "urlset";
  entries: SitemapEntry[];
}

const entries = (xml: string, tag: string): SitemapEntry[] =>
  xmlAll(xml, tag)
    .map((e) => ({ loc: xmlOne(e, "loc"), lastmod: xmlOne(e, "lastmod") || null }))
    .filter((e) => e.loc);

/** A sitemap's XML → its entries; null when it is not a sitemap (an HTML page, a challenge). */
export function parseSitemap(xml: string): Sitemap | null {
  if (/<sitemapindex[\s>]/i.test(xml)) return { kind: "index", entries: entries(xml, "sitemap") };
  if (/<urlset[\s>]/i.test(xml)) return { kind: "urlset", entries: entries(xml, "url") };
  return null;
}

/** Sitemaps are at most 50 MB uncompressed (sitemaps.org): a bigger gzip is not a sitemap. */
const MAX_BYTES = 50 * 1024 * 1024;

/** The body as text: a gzip file (sitemap.xml.gz) unpacked, anything else as sent. */
export function bodyText(r: HttpResult): string {
  return isGzip(r.bytes) ? gunzipSync(r.bytes, { maxOutputLength: MAX_BYTES }).toString("utf8") : r.text;
}

/** What a server last said about a file, sent back so an unchanged one answers 304. */
export interface Validators {
  etag: string | null;
  last_modified: string | null;
}

export type SitemapRead =
  | { status: "changed"; sitemap: Sitemap; validators: Validators }
  | { status: "unchanged" }
  | { status: "refused"; why: string };

export const XML_ACCEPT = "application/xml,text/xml;q=0.9,*/*;q=0.8";

/**
 * One sitemap file, read conditionally: unchanged (304), changed (its entries and new validators),
 * or refused (403, 429, a challenge). Anything else throws, so a sitemap that could not be read is
 * never taken for one that lists nothing.
 */
export async function readSitemap(url: string, http: Http, prev: Validators | null): Promise<SitemapRead> {
  const headers: Record<string, string> = { accept: XML_ACCEPT };
  if (prev?.etag) headers["if-none-match"] = prev.etag;
  if (prev?.last_modified) headers["if-modified-since"] = prev.last_modified;
  const r = await http.request(url, { headers });
  if (r.status === 304) return { status: "unchanged" };
  const sitemap = r.status === 200 ? parseSitemap(bodyText(r)) : null;
  const refused = refusalOf(r, !!sitemap);
  if (refused) return { status: "refused", why: refused };
  if (r.status !== 200) throw new HttpError(`HTTP ${r.status} from sitemap ${url}`, url, String(r.status));
  if (!sitemap) throw new HttpError(`not a sitemap: ${url}`, url, "not-sitemap");
  return { status: "changed", sitemap, validators: { etag: r.headers?.etag ?? null, last_modified: r.headers?.["last-modified"] ?? null } };
}

// ---------- robots.txt ----------

export interface Robots {
  /** [allow, pattern] pairs for this reader: its own group if one names it, else the "*" group. */
  rules: [boolean, string][];
  /** Crawl-delay in seconds, where given. */
  delay: number | null;
}

/** robots.txt → the rules for one user agent (its product token, e.g. "openroles-india-mcp"), as RFC 9309 groups them. */
export function parseRobots(txt: string, agent: string): Robots {
  const groups: { agents: string[]; rules: [boolean, string][]; delay: number | null }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let agentLine = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === "user-agent") {
      if (!cur || !agentLine) groups.push((cur = { agents: [], rules: [], delay: null }));
      cur.agents.push(value.toLowerCase());
      agentLine = true;
      continue;
    }
    agentLine = false;
    if (!cur) continue;
    if (key === "allow" || key === "disallow") {
      if (value) cur.rules.push([key === "allow", value]);
    } else if (key === "crawl-delay") {
      const d = Number(value);
      if (Number.isFinite(d) && d >= 0) cur.delay = d;
    }
  }
  const me = agent.toLowerCase();
  const own = groups.filter((g) => g.agents.includes(me));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  const delays = chosen.map((g) => g.delay).filter((d): d is number => d !== null);
  return { rules: chosen.flatMap((g) => g.rules), delay: delays.length ? Math.max(...delays) : null };
}

/** A robots.txt path pattern as a regex: "*" any characters, a final "$" the end, the rest literal. */
const patternRe = (p: string) =>
  new RegExp(
    `^${p
      .replace(/[.+?^${}()|[\]\\]/g, (c) => (c === "$" ? c : `\\${c}`))
      .replace(/\*/g, ".*")
      .replace(/\$(?!$)/g, () => "\\$")}`,
  );

/** May this path (with its query) be read? The longest matching rule wins; on a tie, allow. */
export function robotsAllow(robots: Robots, path: string): boolean {
  let best: { allow: boolean; len: number } | null = null;
  for (const [allow, pattern] of robots.rules) {
    if (!patternRe(pattern).test(path)) continue;
    if (!best || pattern.length > best.len || (pattern.length === best.len && allow)) best = { allow, len: pattern.length };
  }
  return best?.allow ?? true;
}

export type RobotsRead = { status: "ok"; robots: Robots } | { status: "refused"; why: string } | { status: "unreadable"; why: string };

/**
 * A site's robots.txt: none (404 and the like) allows everything; a refusal is a refusal; a server
 * error or a failed request means no page is read this time, since what it forbids is unknown.
 */
export async function readRobots(host: string, http: Http, agent: string): Promise<RobotsRead> {
  const url = `https://${host}/robots.txt`;
  let r: HttpResult;
  try {
    r = await http.request(url, { headers: { accept: "text/plain,*/*;q=0.8" } });
  } catch (e) {
    return { status: "unreadable", why: (e as Error).message };
  }
  const refused = refusalOf(r, false);
  if (refused) return { status: "refused", why: refused };
  if (r.status === 200) return { status: "ok", robots: parseRobots(r.text, agent) };
  if (r.status >= 400 && r.status < 500) return { status: "ok", robots: { rules: [], delay: null } };
  return { status: "unreadable", why: `HTTP ${r.status} from ${url}` };
}
