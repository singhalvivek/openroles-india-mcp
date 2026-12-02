import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { enc, need, unique } from "./common.ts";

interface WorkableJob {
  title: string;
  shortcode: string;
  employment_type?: string | null;
  telecommuting?: boolean;
  department?: string | null;
  url: string;
  application_url?: string;
  published_on?: string | null;
  created_at?: string | null;
  country?: string | null;
  city?: string | null;
  state?: string | null;
  experience?: string | null;
  locations?: { country?: string; countryCode?: string; city?: string; region?: string }[];
  description?: string | null;
}

export function workableJob(slug: string, company: string, x: WorkableJob): Job | null {
  const locs = x.locations?.length ? x.locations : [{ city: x.city ?? "", region: x.state ?? "", country: x.country ?? "" }];
  const location = unique(locs.map((l) => unique([l.city, l.region, l.country]).join(", "))).join("; ");
  const code = locs.some((l) => "countryCode" in l && l.countryCode === "IN") ? "IN" : null;
  const place = placeOf(location, code);
  if (!place.india) return null;
  const description = htmlToText(x.description);
  const exp = experienceFrom(description);
  return {
    id: `workable:${slug}:${x.shortcode}`,
    ats: "workable",
    slug,
    company,
    title: x.title.trim(),
    location,
    cities: place.cities,
    remote: place.remote || !!x.telecommuting,
    workplace: x.telecommuting ? "remote" : workplaceOf(location),
    employment_type: x.employment_type || null,
    department: x.department || null,
    seniority: x.experience || null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    published_at: iso(x.published_on ?? x.created_at),
    url: x.url,
    apply_url: x.application_url ?? x.url,
    description,
  };
}

/** The account widget returns every job with its description in one call. */
async function account(slug: string, http: Http) {
  const r = await http.request(`https://apply.workable.com/api/v1/widget/accounts/${enc(slug)}?details=true`);
  if (r.status === 404) return null;
  const body = need<{ name?: string; jobs?: WorkableJob[] }>(r);
  return { name: body.name?.trim() ?? "", jobs: body.jobs ?? [] };
}

export const workable: Adapter = {
  ats: "workable",
  boardUrl: (slug) => `https://apply.workable.com/${enc(slug)}/`,

  async list(slug, http) {
    const a = await account(slug, http);
    if (!a) return null;
    return { company: a.name || null, total: a.jobs.length, jobs: a.jobs.map((j) => workableJob(slug, a.name, j)).filter((j): j is Job => j !== null) };
  },

  async get(slug, jobId, http) {
    const a = await account(slug, http);
    const hit = a?.jobs.find((j) => j.shortcode === jobId);
    return a && hit ? workableJob(slug, a.name, hit) : null;
  },
};
