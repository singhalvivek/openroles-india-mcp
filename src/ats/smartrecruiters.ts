import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { enc, need } from "./common.ts";

const API = "https://api.smartrecruiters.com/v1/companies";
const PAGE = 100;
const MAX_PAGES = 30;

interface SrPosting {
  id: string;
  name: string;
  releasedDate?: string | null;
  company?: { identifier?: string; name?: string } | null;
  location?: { city?: string; region?: string; country?: string; fullLocation?: string; remote?: boolean; hybrid?: boolean } | null;
  department?: { label?: string } | null;
  function?: { label?: string } | null;
  typeOfEmployment?: { label?: string } | null;
  experienceLevel?: { label?: string } | null;
  active?: boolean;
  postingUrl?: string;
  applyUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> } | null;
}

const SECTIONS = ["companyDescription", "jobDescription", "qualifications", "additionalInformation"];

export function smartrecruitersJob(slug: string, x: SrPosting): Job | null {
  const l = x.location ?? {};
  const location = l.fullLocation?.replace(/,\s*,/g, ",").trim() || [l.city, l.region, l.country].filter(Boolean).join(", ");
  const place = placeOf(location, l.country);
  if (!place.india) return null;
  const description = SECTIONS.map((k) => x.jobAd?.sections?.[k])
    .filter((s) => s?.text)
    .map((s) => `${s!.title ? `${s!.title}\n` : ""}${htmlToText(s!.text)}`)
    .join("\n\n");
  const exp = description ? experienceFrom(description) : null;
  const url = x.postingUrl ?? `https://jobs.smartrecruiters.com/${enc(slug)}/${enc(x.id)}`;
  return {
    id: `smartrecruiters:${slug}:${x.id}`,
    ats: "smartrecruiters",
    slug,
    company: x.company?.name?.trim() ?? "",
    title: x.name.trim(),
    location,
    cities: place.cities,
    remote: place.remote || !!l.remote,
    workplace: l.remote ? "remote" : l.hybrid ? "hybrid" : "onsite",
    employment_type: x.typeOfEmployment?.label ?? null,
    department: x.department?.label || x.function?.label || null,
    seniority: x.experienceLevel?.label ?? null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    published_at: iso(x.releasedDate),
    url,
    apply_url: x.applyUrl ?? url,
    description,
  };
}

/** SmartRecruiters filters by country on its side, so only India pages are read; descriptions come per posting. */
export const smartrecruiters: Adapter = {
  ats: "smartrecruiters",
  boardUrl: (slug) => `https://jobs.smartrecruiters.com/${enc(slug)}`,

  async list(slug, http) {
    const all = need<{ totalFound?: number }>(await http.request(`${API}/${enc(slug)}/postings?limit=1`));
    const jobs: Job[] = [];
    let company: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const body = need<{ totalFound?: number; content?: SrPosting[] }>(
        await http.request(`${API}/${enc(slug)}/postings?country=in&limit=${PAGE}&offset=${page * PAGE}`),
      );
      for (const p of body.content ?? []) {
        company ??= p.company?.name ?? null;
        const j = smartrecruitersJob(slug, p);
        if (j) jobs.push(j);
      }
      if ((body.content?.length ?? 0) < PAGE || (page + 1) * PAGE >= (body.totalFound ?? 0)) break;
    }
    // Any company id answers 200 with no postings, so an empty board is indistinguishable from none.
    return { company, total: all.totalFound ?? jobs.length, jobs };
  },

  async get(slug, jobId, http) {
    const r = await http.request(`${API}/${enc(slug)}/postings/${enc(jobId)}`);
    if (r.status === 404) return null;
    const p = need<SrPosting>(r);
    return p.active === false ? null : smartrecruitersJob(slug, p);
  },

  async complete(job, http) {
    const jobId = job.id.split(":").slice(2).join(":");
    return (await smartrecruiters.get(job.slug, jobId, http)) ?? job;
  },
};
