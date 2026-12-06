import { HttpError, type Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { companyName, decodeEntities, experienceFrom, htmlToText, iso, money, workplaceOf, yearsBand } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { enc, need, unique } from "./common.ts";

/**
 * Keka's careers pages (https://<board>.keka.com/careers/) load every active job, with its
 * description, from one JSON call keyed by the company's portal id. The id is not in the board's
 * name: it is read from the careers page each time (a 2 KB page), so a board is just the subdomain
 * and a careers link names it fully.
 */
const site = (slug: string) => `https://${enc(slug)}.keka.com`;

interface KekaJob {
  id: number | string;
  title: string;
  description?: string | null;
  departmentName?: string | null;
  jobLocations?: { name?: string | null; city?: string | null; state?: string | null; countryCode?: string | null; countryName?: string | null }[] | null;
  experience?: string | null;
  salaryRange?: { minimum?: number | null; maximum?: number | null; currency?: string | null } | null;
  publishedOn?: string | null;
}

export function kekaJob(slug: string, company: string, x: KekaJob): Job | null {
  // Country codes are Keka's own (the Philippines is "RP"), so the country's name decides.
  const india = (x.jobLocations ?? [])
    .map((l) => ({ text: unique([l.city || l.name, l.countryName]).join(", "), country: l.countryName ?? "" }))
    .filter((l) => /^india$/i.test(l.country) || (!l.country && placeOf(l.text).india));
  if (!india.length) return null;
  const location = unique(india.map((l) => l.text)).join("; ");
  const place = placeOf(location, "IN");
  const description = htmlToText(x.description);
  const exp = yearsBand(x.experience) ?? (description ? experienceFrom(description) : null);
  const s = x.salaryRange;
  const url = `${site(slug)}/careers/jobdetails/${enc(String(x.id))}`;
  return {
    id: `keka:${slug}:${x.id}`,
    ats: "keka",
    slug,
    company,
    title: decodeEntities(x.title).trim(),
    location,
    cities: place.cities,
    remote: place.remote,
    workplace: workplaceOf(location),
    employment_type: null,
    department: x.departmentName?.trim() || null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: s ? money(s.minimum, s.maximum, s.currency, null) : null,
    published_at: iso(x.publishedOn),
    url,
    apply_url: url,
    description,
  };
}

/** The board's name and jobs, or null when Keka has no such company or its careers page is off. */
async function board(slug: string, http: Http): Promise<{ company: string; jobs: KekaJob[] } | null> {
  if (!/^[a-z0-9-]+$/i.test(slug)) return null;
  const page = await http.request(`${site(slug)}/careers/`, { headers: { accept: "text/html" } });
  // An unknown company is sent to /careers/Content/TenantNotFound.html, a company with its careers page off to /Content/403.html.
  if (page.status === 404 || /TenantNotFound|\/Content\/403\.html/i.test(page.url) || /<title>\s*Invalid Tenant/i.test(page.text)) return null;
  if (page.status !== 200) throw new HttpError(`HTTP ${page.status} from ${page.url}`, page.url, String(page.status));
  const portal = page.text.match(/\/ats\/documents\/([0-9a-f-]{36})\/careerportal\//i)?.[1];
  if (!portal) throw new HttpError(`no careers portal id on ${page.url}`, page.url, "no-portal");
  const named = page.text.match(/<title>([^<]*)<\/title>/i)?.[1] || page.text.match(/<meta property="og:title" content="([^"]*)"/i)?.[1] || "";
  const title = companyName(decodeEntities(named));
  const jobs = need<KekaJob[]>(await http.request(`${site(slug)}/careers/api/embedjobs/default/active/${portal}`));
  return { company: title, jobs: Array.isArray(jobs) ? jobs : [] };
}

export const keka: Adapter = {
  ats: "keka",
  boardUrl: (slug) => `${site(slug)}/careers/`,

  async list(slug, http) {
    const b = await board(slug, http);
    if (!b) return null;
    return { company: b.company || null, total: b.jobs.length, jobs: b.jobs.map((j) => kekaJob(slug, b.company, j)).filter((j): j is Job => j !== null) };
  },

  async get(slug, jobId, http) {
    const b = await board(slug, http);
    const hit = b?.jobs.find((j) => String(j.id) === jobId);
    return b && hit ? kekaJob(slug, b.company, hit) : null;
  },
};
