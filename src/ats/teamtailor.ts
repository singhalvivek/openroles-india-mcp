import { HttpError, type Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf } from "../text.ts";
import type { Adapter, Job, Workplace } from "../types.ts";
import { enc, unique, xmlAll, xmlOne } from "./common.ts";

/**
 * Teamtailor's public RSS feed: every published job with its description, at
 * https://<board>.teamtailor.com/jobs.rss. Locations come with their country.
 */
const feedUrl = (slug: string) => `https://${enc(slug)}.teamtailor.com/jobs.rss`;

const REMOTE: Record<string, Workplace> = { fully: "remote", hybrid: "hybrid", none: "onsite", temporary: "remote" };

/** A job's id: the number its link starts with (…/jobs/8845258-sales-representative). */
export const teamtailorId = (link: string) => link.match(/\/jobs\/(\d+)/)?.[1] ?? null;

export function teamtailorJob(slug: string, company: string, item: string): Job | null {
  const link = xmlOne(item, "link");
  const id = teamtailorId(link);
  const title = xmlOne(item, "title");
  if (!id || !title) return null;
  const places = xmlAll(item, "tt:location").map((l) => ({ text: unique([xmlOne(l, "tt:city"), xmlOne(l, "tt:name"), xmlOne(l, "tt:country")]).join(", "), country: xmlOne(l, "tt:country") }));
  const india = places.filter((p) => /^india$/i.test(p.country) || placeOf(p.text).india);
  if (!india.length) return null;
  const location = india.map((p) => p.text).join("; ");
  const place = placeOf(location, "IN");
  const description = htmlToText(xmlOne(item, "description"));
  const exp = description ? experienceFrom(description) : null;
  const status = xmlOne(item, "remoteStatus").toLowerCase();
  return {
    id: `teamtailor:${slug}:${id}`,
    ats: "teamtailor",
    slug,
    company,
    title,
    location,
    cities: place.cities,
    remote: place.remote || status === "fully",
    workplace: REMOTE[status] ?? workplaceOf(location),
    employment_type: null,
    department: xmlOne(item, "tt:department") || null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    published_at: iso(xmlOne(item, "pubDate")),
    url: link,
    apply_url: link,
    description,
  };
}

/** The feed's company name and items, or null when the board does not exist. */
async function feed(slug: string, http: Http): Promise<{ company: string; items: string[] } | null> {
  const r = await http.request(feedUrl(slug));
  if (r.status === 404) return null;
  if (r.status !== 200) throw new HttpError(`HTTP ${r.status} from ${r.url}`, r.url, String(r.status));
  if (!/<rss[\s>]/.test(r.text)) return null;
  const channel = r.text.split("<item>")[0] ?? "";
  return { company: xmlOne(channel, "title"), items: xmlAll(r.text, "item") };
}

export const teamtailor: Adapter = {
  ats: "teamtailor",
  boardUrl: (slug) => `https://${enc(slug)}.teamtailor.com/jobs`,

  async list(slug, http) {
    const f = await feed(slug, http);
    if (!f) return null;
    const jobs = f.items.map((i) => teamtailorJob(slug, f.company, i)).filter((j): j is Job => j !== null);
    return { company: f.company || null, total: f.items.length, jobs };
  },

  async get(slug, jobId, http) {
    const f = await feed(slug, http);
    const hit = f?.items.find((i) => teamtailorId(xmlOne(i, "link")) === jobId);
    return f && hit ? teamtailorJob(slug, f.company, hit) : null;
  },
};
