import { HttpError, type Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { companyName, decodeEntities, experienceFrom, htmlToText, iso, workplaceOf, yearsBand } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { unique, xmlAll, xmlOne } from "./common.ts";

/**
 * Zoho Recruit career sites: https://<portal>.zohorecruit.in/jobs/Careers (also .com and .eu, or
 * an employer's own domain such as careers.zohocorp.com). A board is the site's host.
 *
 * Two public reads, merged by job id:
 * - the careers page carries its jobs as JSON in a hidden input, with city, state and country as
 *   fields, the date opened and the years asked for; but the employer chooses its fields, and some
 *   sites list only some jobs there or cut descriptions short;
 * - the site's RSS feed (`/jobs/Careers/rss`) lists every job with its full description, but its
 *   location is free text inside the description ("Location: Chennai Tamil Nadu India"), and an
 *   employer can turn the feed off.
 */
const isHost = (slug: string) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(slug);
const careers = (slug: string) => `https://${slug.toLowerCase()}/jobs/Careers`;

interface ZohoRow {
  id: string;
  Posting_Title?: string | null;
  Job_Opening_Name?: string | null;
  Job_Description?: string | null;
  City?: string | null;
  State?: string | null;
  Country?: string | null;
  Country1?: string | null;
  Remote_Job?: boolean | null;
  Job_Type?: string | null;
  Work_Experience?: string | null;
  Date_Opened?: string | null;
  Publish?: boolean | null;
}

/** A hidden input's value on the careers page, as JSON. */
function hidden<T>(html: string, id: string): T | null {
  const tag = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`))?.[0];
  const value = tag?.match(/\bvalue="([^"]*)"/)?.[1];
  if (value === undefined) return null;
  try {
    return JSON.parse(decodeEntities(value)) as T;
  } catch {
    return null;
  }
}

/** "Category: Technology <br><br>Location: Chennai Tamil Nadu India <br><br><br><span id="spandesc">…" → its parts. */
function feedDescription(html: string): { category: string; location: string; body: string } {
  const field = (name: string) => decodeEntities(html.match(new RegExp(`${name}:\\s*([^<]*)<br`, "i"))?.[1] ?? "").trim();
  const at = html.search(/<span id="spandesc">/i);
  return { category: field("Category"), location: field("Location"), body: htmlToText(at >= 0 ? html.slice(at) : html) };
}

const pathTitle = (title: string) => title.replace(/[^A-Za-z0-9]/g, "-");

export function zohoJob(slug: string, company: string, id: string, row: ZohoRow | undefined, item: string | undefined): Job | null {
  const feed = item ? feedDescription(xmlOne(item, "description")) : null;
  const title = decodeEntities(row?.Posting_Title || row?.Job_Opening_Name || (item ? xmlOne(item, "title") : "")).trim();
  if (!title) return null;
  const country = row?.Country || row?.Country1 || "";
  // The page's fields where it names a city or state; else the feed's text; else the country alone.
  const fields = !!(row && (row.City || row.State));
  const location = fields ? unique([row!.City, row!.State, country]).join(", ") : feed?.location || country;
  // The state field is free text and often wrong ("Vijayawada", state "Bengaluru"), so cities come from the city alone.
  const place = fields ? placeOf(unique([row!.City || row!.State, country]).join(", ")) : placeOf(location);
  if (!place.india) return null;
  const description = feed?.body || htmlToText(row?.Job_Description);
  const exp = yearsBand(row?.Work_Experience) ?? (description ? experienceFrom(description) : null);
  const link = item ? xmlOne(item, "link").replace(/\?source=RSS$/i, "") : "";
  const url = link || `${careers(slug)}/${id}/${pathTitle(title)}`;
  return {
    id: `zoho:${slug}:${id}`,
    ats: "zoho",
    slug,
    company,
    title,
    location,
    cities: place.cities,
    remote: place.remote || !!row?.Remote_Job,
    workplace: row?.Remote_Job ? "remote" : workplaceOf(location),
    employment_type: row?.Job_Type?.trim() || null,
    department: feed?.category || null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    published_at: iso(row?.Date_Opened) ?? (item ? iso(xmlOne(item, "pubDate")) : null),
    url,
    apply_url: url,
    description,
  };
}

interface Site {
  company: string;
  ids: string[];
  rows: Map<string, ZohoRow>;
  items: Map<string, string>;
}

/** The careers page and the feed, or null when the site does not exist. */
async function read(slug: string, http: Http): Promise<Site | null> {
  if (!isHost(slug)) return null;
  const page = await http.request(careers(slug), { headers: { accept: "text/html" } });
  if (page.status === 404) return null;
  if (page.status !== 200) throw new HttpError(`HTTP ${page.status} from ${page.url}`, page.url, String(page.status));
  // A portal name Zoho does not know answers 200 with "Page does not exist", which has no job list.
  const rows = hidden<ZohoRow[]>(page.text, "jobs");
  if (!rows) return null;
  const meta = hidden<{ org_info?: { company_name?: string } }>(page.text, "meta");
  const feed = await http.request(`${careers(slug)}/rss`, { headers: { accept: "application/rss+xml" } });
  if (feed.status !== 200) throw new HttpError(`HTTP ${feed.status} from ${feed.url}`, feed.url, String(feed.status));
  // A site whose feed is off answers "Oops! It seems that the joblist has been removed."
  const items = /<rss[\s>]/.test(feed.text) ? xmlAll(feed.text, "item") : [];
  const byId = new Map<string, ZohoRow>(rows.filter((r) => r?.id && r.Publish !== false).map((r) => [String(r.id), r]));
  const itemById = new Map<string, string>();
  for (const i of items) {
    const id = xmlOne(i, "guid") || xmlOne(i, "link").match(/\/jobs\/Careers\/(\d+)/)?.[1];
    if (id) itemById.set(id, i);
  }
  return { company: companyName(meta?.org_info?.company_name ?? ""), ids: unique([...byId.keys(), ...itemById.keys()]), rows: byId, items: itemById };
}

export const zoho: Adapter = {
  ats: "zoho",
  boardUrl: careers,

  async list(slug, http) {
    const s = await read(slug, http);
    if (!s) return null;
    const jobs = s.ids.map((id) => zohoJob(slug, s.company, id, s.rows.get(id), s.items.get(id))).filter((j): j is Job => j !== null);
    return { company: s.company || null, total: s.ids.length, jobs };
  },

  async get(slug, jobId, http) {
    const s = await read(slug, http);
    return s && s.ids.includes(jobId) ? zohoJob(slug, s.company, jobId, s.rows.get(jobId), s.items.get(jobId)) : null;
  },
};
