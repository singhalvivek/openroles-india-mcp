/**
 * RSS feeds: any search as a feed a reader can follow (GET /feed, the same parameters as
 * /api/search), newest jobs first. Alerts with no account, no email and nothing stored about the
 * reader: their feed reader asks again, and a new job shows up as a new item. Pure functions here;
 * src/public.ts answers the request (gate, cache, count).
 */
import { canonicalCity } from "./india.ts";
import type { SearchFilter, SearchResult } from "./search.ts";
import { roleTitle, SITE_NAME } from "./site.ts";

/** Items in a feed: the newest this many jobs (search_jobs' most per call). */
export const FEED_ITEMS = 50;

const XML_CHARS = /[^\u0009\u000a\u000d -퟿-�]/g;
/** Text as XML character data: escaped, and without the control characters XML forbids (employer text can hold them). */
export const xmlEscape = (s: string) =>
  s.replace(XML_CHARS, "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

/** RSS dates are RFC 822: "Sat, 05 Dec 2026 10:00:00 GMT". */
const rfc822 = (iso: string) => new Date(iso).toUTCString();

const list = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** A feed's title from its search: "Backend jobs in Pune or Bengaluru matching "kafka" · OpenRoles India". */
export function feedTitle(f: SearchFilter): string {
  const roles = list(f.role);
  const what = f.walk_in ? "Walk-in drives" : roles.length === 1 ? `${roleTitle(roles[0]!)} jobs` : roles.length ? `${roles.map(roleTitle).join(", ")} jobs` : "Jobs";
  const cities = list(f.city).map((c) => canonicalCity(c) ?? c.trim());
  const where = cities.length ? ` in ${cities.join(" or ")}` : f.remote ? " (remote) in India" : " in India";
  const skills = list(f.skills);
  const extra = [f.query ? `matching "${f.query}"` : "", skills.length ? `with ${skills.join(" or ")}` : "", f.max_experience_years != null ? `for ${f.max_experience_years} years' experience` : ""]
    .filter(Boolean)
    .join(", ");
  return `${what}${where}${extra ? ` ${extra}` : ""} · ${SITE_NAME}`;
}

/**
 * A search's feed address: /feed with the website's search parameters (lists comma-separated),
 * which src/public.ts reads back with searchArgs. Paging and sorting are left out: a feed is
 * always the newest jobs.
 */
export function feedUrl(site: string, f: SearchFilter): string {
  const p = new URLSearchParams();
  const put = (k: string, v: unknown) => {
    const xs = list(v as unknown[] | unknown).filter((x) => x != null && x !== "");
    if (xs.length) p.set(k, xs.map(String).join(","));
  };
  put("q", f.query);
  put("role", f.role);
  put("city", f.city);
  put("years", f.max_experience_years);
  put("skills", f.skills);
  put("level", f.level);
  put("type", f.employment_type);
  put("company", f.company);
  if (f.remote != null) p.set("remote", String(f.remote));
  if (f.walk_in != null) p.set("walk_in", String(f.walk_in));
  const qs = p.toString();
  return `${site}/feed${qs ? `?${qs}` : ""}`;
}

/** One job as an item's text: what a reader needs to decide, then the start of the posting. */
function itemText(j: SearchResult["jobs"][number]): string {
  const facts = [
    j.company,
    j.cities.length ? j.cities.join(", ") : j.location,
    j.workplace,
    j.experience,
    j.salary,
    j.walk_in ? `walk-in drive${j.walk_in.dates.length ? ` on ${j.walk_in.dates.join(", ")}` : ""}${j.walk_in.passed ? " (passed)" : ""}` : null,
  ].filter(Boolean);
  return `${facts.join(" · ")}\n\n${j.snippet}`;
}

/**
 * The feed: channel and items as RSS 2.0. link is the same search on the website; self the feed's
 * own address. A job's guid is its id, so a reader shows it once however often it asks.
 */
export function feedXml(r: SearchResult, ch: { title: string; link: string; self: string; now: Date }): string {
  const items = r.jobs.map((j) => {
    const when = j.published_at ?? j.first_seen;
    return [
      "    <item>",
      `      <title>${xmlEscape(`${j.title} · ${j.company}`)}</title>`,
      `      <link>${xmlEscape(j.url)}</link>`,
      `      <guid isPermaLink="false">${xmlEscape(j.id)}</guid>`,
      `      <pubDate>${rfc822(when)}</pubDate>`,
      ...j.roles.map((role) => `      <category>${xmlEscape(role)}</category>`),
      `      <description>${xmlEscape(itemText(j))}</description>`,
      "    </item>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${xmlEscape(ch.title)}</title>`,
    `    <link>${xmlEscape(ch.link)}</link>`,
    `    <atom:link href="${xmlEscape(ch.self)}" rel="self" type="application/rss+xml"/>`,
    `    <description>${xmlEscape(`The newest jobs for this search, from employers' own careers pages. ${r.total} match now.`)}</description>`,
    "    <language>en-IN</language>",
    `    <lastBuildDate>${rfc822(ch.now.toISOString())}</lastBuildDate>`,
    "    <ttl>120</ttl>",
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
