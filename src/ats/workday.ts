import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { enc, need } from "./common.ts";

/**
 * Workday career sites, read through the JSON their own pages use (no key). A board is
 * "tenant/wdN/site", as in https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite. The list
 * is filtered to India on Workday's side (each site has its own location facets, found in the first
 * answer), 20 jobs a page; it carries no description and only a relative date ("Posted 3 Days
 * Ago"), so each job's posting is read once, for its text and its date (complete).
 */
const PAGE = 20;
/** 1,000 India jobs a board at most. */
const MAX_PAGES = 50;

interface WdPosting {
  title: string;
  externalPath: string;
  locationsText?: string;
  postedOn?: string;
  bulletFields?: string[];
}
interface WdFacetValue {
  descriptor?: string;
  id?: string;
  count?: number;
  facetParameter?: string;
  values?: WdFacetValue[];
}
interface WdList {
  total?: number;
  jobPostings?: WdPosting[];
  facets?: WdFacetValue[];
}
interface WdDetail {
  jobPostingInfo?: {
    title: string;
    jobDescription?: string;
    location?: string;
    additionalLocations?: string[];
    startDate?: string;
    timeType?: string;
    remoteType?: string;
    jobReqId?: string;
    jobPostingId?: string;
    externalUrl?: string;
    country?: { descriptor?: string; alpha2Code?: string };
    jobRequisitionLocation?: { country?: { alpha2Code?: string } };
  };
}

/** "nvidia/wd5/NVIDIAExternalCareerSite" → its parts; a malformed board name throws. */
export function workdayBoard(slug: string) {
  const [tenant, dc, site, ...rest] = slug.split("/");
  if (!tenant || !dc || !site || rest.length || !/^wd\d+$/.test(dc)) throw new Error(`not a Workday board: "${slug}" (expected tenant/wdN/site)`);
  const host = `https://${tenant}.${dc}.myworkdayjobs.com`;
  return { tenant, dc, site, host, api: `${host}/wday/cxs/${enc(tenant)}/${enc(site)}`, page: `${host}/${enc(site)}` };
}

/** A posting's id: the last part of its path ("Safety-Assessor_JR2029176"), which Workday answers for under any location. */
export const postingId = (externalPath: string) => externalPath.split("/").filter(Boolean).at(-1) ?? externalPath;

/**
 * Where to filter a site's list to India: the facet value named "India" (a country or region
 * level, whatever the site calls it), else every location value in India (cities, "India, Remote").
 * Null when no facet names India: the site lists no job there.
 */
export function indiaFacet(facets: WdFacetValue[] | undefined): Record<string, string[]> | null {
  const exact: [string, string][] = [];
  const places = new Map<string, string[]>();
  const walk = (list: WdFacetValue[] | undefined, param: string | undefined) => {
    for (const v of list ?? []) {
      if (v.values) walk(v.values, v.facetParameter ?? param);
      else if (param && v.id && v.descriptor) {
        if (/^\s*india\s*$/i.test(v.descriptor)) exact.push([param, v.id]);
        else if (/location|countr|region|site/i.test(param) && placeOf(v.descriptor).india) places.set(param, [...(places.get(param) ?? []), v.id]);
      }
    }
  };
  walk(facets, undefined);
  const country = exact.find(([p]) => /countr/i.test(p)) ?? exact[0];
  if (country) return { [country[0]]: [country[1]] };
  const best = [...places].sort((a, b) => b[1].length - a[1].length)[0];
  return best ? { [best[0]]: best[1] } : null;
}

/** "Posted Today", "Posted Yesterday", "Posted 3 Days Ago" → that day; "30+ Days Ago" says too little: null. */
export function postedOn(text: string | undefined, now: Date): string | null {
  const t = (text ?? "").toLowerCase();
  const days = /today/.test(t) ? 0 : /yesterday/.test(t) ? 1 : Number(t.match(/(\d+)\s+days?\s+ago/)?.[1] ?? NaN);
  if (!Number.isFinite(days) || /\+/.test(t)) return null;
  const d = new Date(now.getTime() - days * 86_400_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

/** One posting from the list: no description yet, its date as near as the list says. */
export function workdayListJob(slug: string, p: WdPosting, now: Date): Job {
  const b = workdayBoard(slug);
  const id = postingId(p.externalPath);
  const location = p.locationsText?.trim() ?? "";
  const place = placeOf(location);
  const url = `${b.page}/job/${enc(id)}`;
  return {
    id: `workday:${slug}:${id}`,
    ats: "workday",
    slug,
    company: "",
    title: p.title.trim(),
    location,
    cities: place.cities,
    remote: place.remote,
    workplace: workplaceOf(location),
    employment_type: null,
    department: null,
    seniority: null,
    experience_min: null,
    experience_max: null,
    salary: null,
    published_at: postedOn(p.postedOn, now),
    url,
    apply_url: `${url}/apply`,
    description: "",
  };
}

/** One posting read in full; null when it is not located in India. */
export function workdayJob(slug: string, d: WdDetail): Job | null {
  const i = d.jobPostingInfo;
  if (!i?.title) return null;
  const b = workdayBoard(slug);
  const all = [i.location, ...(i.additionalLocations ?? [])].filter((l): l is string => !!l?.trim());
  const inIndia = all.filter((l) => placeOf(l).india);
  const code = i.jobRequisitionLocation?.country?.alpha2Code ?? i.country?.alpha2Code ?? (/^india$/i.test(i.country?.descriptor ?? "") ? "IN" : null);
  if (!inIndia.length && code !== "IN") return null;
  const location = (inIndia.length ? inIndia : all).join("; ");
  const place = placeOf(location, code === "IN" ? "IN" : null);
  const description = htmlToText(i.jobDescription);
  const exp = description ? experienceFrom(description) : null;
  const id = i.jobPostingId || postingId(i.externalUrl ?? "");
  const url = i.externalUrl || `${b.page}/job/${enc(id)}`;
  return {
    id: `workday:${slug}:${id}`,
    ats: "workday",
    slug,
    company: b.tenant,
    title: i.title.trim(),
    location,
    cities: place.cities,
    remote: place.remote || /remote/i.test(i.remoteType ?? ""),
    workplace: workplaceOf(i.remoteType) ?? workplaceOf(location),
    employment_type: i.timeType || null,
    department: null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    published_at: iso(i.startDate),
    url,
    apply_url: `${url}/apply`,
    description,
  };
}

const JSON_POST = { "content-type": "application/json", accept: "application/json" };
const search = (b: ReturnType<typeof workdayBoard>, http: Http, facets: Record<string, string[]>, offset: number) =>
  http.request(`${b.api}/jobs`, { method: "POST", headers: JSON_POST, body: JSON.stringify({ appliedFacets: facets, limit: PAGE, offset, searchText: "" }) });

export const workday: Adapter = {
  ats: "workday",
  thinList: true,
  boardUrl: (slug) => workdayBoard(slug).page,

  async list(slug, http) {
    const b = workdayBoard(slug);
    const now = new Date();
    const first = await search(b, http, {}, 0);
    // An unknown tenant or site: 404, or 422 / 400 with an error page.
    if (first.status === 404 || first.status === 422 || first.status === 400) return null;
    const all = need<WdList>(first);
    const total = all.total ?? 0;
    const india = indiaFacet(all.facets);
    if (!india) return { company: null, total, jobs: [] };
    const jobs: Job[] = [];
    let indiaTotal = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const body = need<WdList>(await search(b, http, india, page * PAGE));
      // Only the first page states the total; later ones say 0.
      if (page === 0) indiaTotal = body.total ?? 0;
      for (const p of body.jobPostings ?? []) jobs.push(workdayListJob(slug, p, now));
      if ((body.jobPostings?.length ?? 0) < PAGE || (page + 1) * PAGE >= indiaTotal) break;
    }
    return { company: null, total, jobs };
  },

  async get(slug, jobId, http) {
    const r = await http.request(`${workdayBoard(slug).api}/job/${enc(jobId)}`, { headers: { accept: "application/json" } });
    if (r.status === 404 || r.status === 410) return null;
    return workdayJob(slug, need<WdDetail>(r));
  },

  async complete(job, http) {
    const jobId = job.id.split(":").slice(2).join(":");
    return (await workday.get(job.slug, jobId, http)) ?? job;
  },
};
