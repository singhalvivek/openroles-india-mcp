import { HttpError, type Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { companyName, experienceFrom, htmlToText, money, workplaceOf } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { xmlOne } from "./common.ts";

/**
 * SAP SuccessFactors career sites (Recruiting Marketing): each employer's site publishes every
 * job, with its description, as a Google Base RSS feed at https://<host>/sitemal.xml. A board is
 * the site's host (careers.tatamotors.com). /services/ is closed to robots, so its RSS is not used.
 *
 * The feed carries no posting date, so a job is dated when first seen. Feeds are big (Wipro's was
 * 49 MB and took over 3 minutes on 2026-12-06): the read gets a long timeout, and items are parsed
 * one at a time, India ones only. A site behind a bot challenge (jobs.sap.com) is not read.
 */
const isHost = (slug: string) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(slug);
const feedUrl = (slug: string) => `https://${slug.toLowerCase()}/sitemal.xml`;
const FEED_TIMEOUT_MS = 10 * 60_000;

/** "Bengaluru, IND-29, IN, 560035", "Bangalore, Karnataka, IN India, 560087", "Lucknow, IN" → "IN". */
/**
 * The country code in a feed's location: the LAST part that starts with two capitals ("Pune
 * Biotech, MH, IN" is India, not "MH"; "Indianapolis, IN, US" is the US, not India; "Bangalore,
 * Karnataka, IN India, 560087" is India). Taking the first such part dropped jobs whose state
 * code comes before the country (2026-12-06: Hero MotoCorp 2 of 96, Lupin 0 of 33).
 */
export const countryOf = (location: string): string | null =>
  location
    .split(",")
    .map((p) => p.trim())
    .filter((p) => /^[A-Z]{2}(?:\s|$)/.test(p))
    .at(-1)
    ?.slice(0, 2) ?? null;

export function successfactorsJob(slug: string, company: string, item: string): Job | null {
  const id = xmlOne(item, "g:id") || xmlOne(item, "guid");
  const location = xmlOne(item, "g:location");
  const code = countryOf(location);
  const place = placeOf(location, code);
  // The location is checked before anything else is read: most of a big feed is elsewhere.
  if (!id || !place.india || (code && code !== "IN")) return null;
  // Titles end with the location: "Senior Manager (L5) - Engineer PAT Module (Lucknow, IN)".
  const full = xmlOne(item, "title");
  const title = (full.endsWith(` (${location})`) ? full.slice(0, -location.length - 3) : full).trim();
  if (!title) return null;
  // Some sites write Windows line ends into their descriptions.
  const description = htmlToText(xmlOne(item, "description").replace(/\r/g, ""));
  const exp = description ? experienceFrom(description) : null;
  const fn = xmlOne(item, "g:job_function");
  const url = xmlOne(item, "link") || `https://${slug}/job/${id}/`;
  return {
    id: `successfactors:${slug}:${id}`,
    ats: "successfactors",
    slug,
    company,
    title,
    location,
    cities: place.cities,
    remote: place.remote,
    workplace: workplaceOf(location),
    employment_type: null,
    // Some sites fill the job function with "Yes".
    department: fn && !/^(yes|no)$/i.test(fn) ? fn : null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    // The feed gives an amount without its currency or period.
    salary: money(xmlOne(item, "g:salary"), null, null, null),
    published_at: null,
    url,
    apply_url: url,
    description,
  };
}

/** The feed's text, or null when the site has none. */
async function feed(slug: string, http: Http): Promise<string | null> {
  if (!isHost(slug)) return null;
  const r = await http.request(feedUrl(slug), { headers: { accept: "application/rss+xml, text/xml" }, timeoutMs: FEED_TIMEOUT_MS });
  if (/<title>\s*Just a moment|challenge-platform|cf-chl-/i.test(r.text.slice(0, 20_000))) {
    throw new HttpError(`${slug} answers with a bot challenge: not read`, r.url, "challenge");
  }
  if (r.status === 404) return null;
  if (r.status !== 200) throw new HttpError(`HTTP ${r.status} from ${r.url}`, r.url, String(r.status));
  return /<rss[\s>]/.test(r.text.slice(0, 2000)) ? r.text : null;
}

/** Each `<item>` in turn, without holding them all. */
function* items(xml: string): Generator<string> {
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) yield m[1]!;
}

/** The channel's title, before " | " ("Wipro Careers | Reinvent Your World" → "Wipro"). */
function channelName(xml: string): string {
  const head = xml.slice(0, Math.max(0, xml.indexOf("<item>")) || 5000);
  return companyName(xmlOne(head, "title").split(/\s+\|\s+/)[0] ?? "");
}

export const successfactors: Adapter = {
  ats: "successfactors",
  // Whole feeds of every job worldwide (Wipro's is 49 MB): once a day is enough, and kind to the employer.
  readEveryHours: 24,
  boardUrl: (slug) => `https://${slug.toLowerCase()}/`,

  async list(slug, http) {
    const xml = await feed(slug, http);
    if (xml === null) return null;
    const company = channelName(xml);
    const jobs: Job[] = [];
    let total = 0;
    for (const item of items(xml)) {
      total++;
      const j = successfactorsJob(slug, company, item);
      if (j) jobs.push(j);
    }
    return { company: company || null, total, jobs };
  },

  async get(slug, jobId, http) {
    const xml = await feed(slug, http);
    if (xml === null) return null;
    for (const item of items(xml)) {
      if (xmlOne(item, "g:id") === jobId || xmlOne(item, "guid") === jobId) return successfactorsJob(slug, channelName(xml), item);
    }
    return null;
  },
};
