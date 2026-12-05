import { HttpError, type Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, money, workplaceOf } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { enc, xmlAll, xmlOne, xmlText } from "./common.ts";

/**
 * Personio's public XML feed: every open position of a company with its description, at
 * https://<board>.jobs.personio.de/xml. Offices are names only (no country), so a job counts as
 * India where an office names an Indian city or India.
 */
const feedUrl = (slug: string) => `https://${enc(slug)}.jobs.personio.de/xml?language=en`;

/** "7-10", "2+", "lt-1", "1-2" (Personio's bands) → years. */
function years(band: string): { min: number; max: number | null } | null {
  const m = band.match(/(\d+)\s*-\s*(\d+)/);
  if (m) return { min: Number(m[1]), max: Number(m[2]) };
  const plus = band.match(/(\d+)\s*\+|more-than-(\d+)/);
  if (plus) return { min: Number(plus[1] ?? plus[2]), max: null };
  return /lt-1|less/.test(band) ? { min: 0, max: 1 } : null;
}

export function personioJob(slug: string, xml: string): Job | null {
  const id = xmlOne(xml, "id");
  const title = xmlOne(xml, "name");
  if (!id || !title) return null;
  const offices = [xmlOne(xml, "office"), ...xmlAll(xmlAll(xml, "additionalOffices")[0] ?? "", "office").map(xmlText)].filter(Boolean);
  const india = offices.filter((o) => placeOf(o).india);
  if (!india.length) return null;
  const location = india.join("; ");
  const place = placeOf(location);
  const description = htmlToText(xmlOne(xml, "jobDescriptionCombined"));
  const band = years(xmlOne(xml, "yearsOfExperience"));
  const exp = band ?? (description ? experienceFrom(description) : null);
  const s = xmlAll(xml, "salaryInformation")[0];
  const url = xmlOne(xml, "applyUrl") || `https://${enc(slug)}.jobs.personio.de/job/${enc(id)}`;
  return {
    id: `personio:${slug}:${id}`,
    ats: "personio",
    slug,
    company: xmlOne(xml, "subcompany"),
    title,
    location,
    cities: place.cities,
    remote: place.remote,
    workplace: workplaceOf(location),
    employment_type: [xmlOne(xml, "employmentType"), xmlOne(xml, "schedule")].filter(Boolean).join(", ") || null,
    department: xmlOne(xml, "department") || null,
    seniority: xmlOne(xml, "seniority") || null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: s ? money(xmlOne(s, "min"), xmlOne(s, "max"), xmlOne(s, "currencyCode"), xmlOne(s, "type")) : null,
    published_at: iso(xmlOne(xml, "createdAt")),
    url,
    apply_url: url,
    description,
  };
}

/** The feed's positions, or null when the board does not exist. */
async function feed(slug: string, http: Http): Promise<string[] | null> {
  const r = await http.request(feedUrl(slug));
  if (r.status === 404) return null;
  if (r.status !== 200) throw new HttpError(`HTTP ${r.status} from ${r.url}`, r.url, String(r.status));
  // A board name Personio does not know answers 200 with its own sign-in page, not the feed.
  if (!/<workzag-jobs/.test(r.text)) return null;
  return xmlAll(r.text, "position");
}

export const personio: Adapter = {
  ats: "personio",
  boardUrl: (slug) => `https://${enc(slug)}.jobs.personio.de/`,

  async list(slug, http) {
    const positions = await feed(slug, http);
    if (!positions) return null;
    const jobs = positions.map((p) => personioJob(slug, p)).filter((j): j is Job => j !== null);
    const company = positions.map((p) => xmlOne(p, "subcompany")).find(Boolean) ?? null;
    return { company, total: positions.length, jobs };
  },

  async get(slug, jobId, http) {
    const hit = (await feed(slug, http))?.find((p) => xmlOne(p, "id") === jobId);
    return hit ? personioJob(slug, hit) : null;
  },
};
