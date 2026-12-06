import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf, yearsBand } from "../text.ts";
import type { Adapter, Job } from "../types.ts";
import { enc, need, unique } from "./common.ts";

/**
 * Oracle Recruiting Cloud: each employer's candidate site is on its own Oracle host
 * (eeho.fa.us2.oraclecloud.com) under a site number (CX_45001). A board is `<host>/<site>`.
 * The public REST resources its pages use filter by location on Oracle's side, so only India
 * pages are read; descriptions come from one call per job, fetched once.
 *
 * A site number the host does not have answers with the host's jobs all the same, so a board is
 * added by hand from a careers link, never guessed.
 */
const PAGE = 200;
const MAX_PAGES = 25;

interface OracleLocation {
  Name?: string | null;
  CountryCode?: string | null;
}

interface OracleReq {
  Id: string;
  Title: string;
  PostedDate?: string | null;
  ExternalPostedStartDate?: string | null;
  PrimaryLocation?: string | null;
  PrimaryLocationCountry?: string | null;
  secondaryLocations?: OracleLocation[] | null;
  WorkplaceType?: string | null;
  JobFamily?: string | null;
  JobFunction?: string | null;
  Category?: string | null;
  JobType?: string | null;
  WorkerType?: string | null;
  ContractType?: string | null;
  JobLevel?: string | null;
  CorporateDescriptionStr?: string | null;
  ExternalDescriptionStr?: string | null;
  ExternalResponsibilitiesStr?: string | null;
  ExternalQualificationsStr?: string | null;
  requisitionFlexFields?: { Prompt?: string; Value?: string }[] | null;
}

/** "eeho.fa.us2.oraclecloud.com/CX_45001" → its host and site, or null. */
export function oracleBoard(slug: string): { host: string; site: string } | null {
  const m = slug.match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)*\.oraclecloud\.com)\/([A-Za-z0-9_]+)$/i);
  return m ? { host: m[1]!.toLowerCase(), site: m[2]! } : null;
}

const api = (host: string) => `https://${host}/hcmRestApi/resources/latest`;
const listUrl = (host: string, site: string, extra: string) =>
  `${api(host)}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=${site},${extra}`;
const jobUrl = (host: string, site: string, id: string) => `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${enc(id)}`;

const SECTIONS = ["CorporateDescriptionStr", "ExternalDescriptionStr", "ExternalResponsibilitiesStr", "ExternalQualificationsStr"] as const;

export function oracleJob(slug: string, x: OracleReq): Job | null {
  const b = oracleBoard(slug);
  if (!b || !x.Id || !x.Title) return null;
  const places = [
    { name: x.PrimaryLocation ?? "", code: x.PrimaryLocationCountry ?? "" },
    ...(Array.isArray(x.secondaryLocations) ? x.secondaryLocations : []).map((l) => ({ name: l.Name ?? "", code: l.CountryCode ?? "" })),
  ];
  const india = places.filter((p) => (p.code ? p.code.toUpperCase() === "IN" : placeOf(p.name).india));
  if (!india.length) return null;
  const location = unique(india.map((p) => p.name)).join("; ") || "India";
  const place = placeOf(location, "IN");
  const description = SECTIONS.map((k) => htmlToText(x[k]))
    .filter(Boolean)
    .join("\n\n");
  const years = x.requisitionFlexFields?.find((f) => /^(years|experience)/i.test(f.Prompt ?? ""))?.Value;
  const exp = yearsBand(years) ?? (description ? experienceFrom(description) : null);
  const url = jobUrl(b.host, b.site, x.Id);
  return {
    id: `oracle:${slug}:${x.Id}`,
    ats: "oracle",
    slug,
    company: "",
    title: x.Title.trim(),
    location,
    cities: place.cities,
    remote: place.remote || /remote/i.test(x.WorkplaceType ?? ""),
    workplace: workplaceOf(x.WorkplaceType) ?? workplaceOf(location),
    employment_type: x.JobType || x.WorkerType || x.ContractType || null,
    department: x.JobFamily || x.Category || x.JobFunction || null,
    seniority: x.JobLevel || null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    published_at: iso(x.PostedDate ?? x.ExternalPostedStartDate),
    url,
    apply_url: url,
    description,
  };
}

interface SearchAnswer {
  items?: { TotalJobsCount?: number; requisitionList?: OracleReq[] }[];
}

async function search(http: Http, url: string) {
  const r = await http.request(url);
  if (r.status === 404) return null;
  return need<SearchAnswer>(r).items?.[0] ?? { TotalJobsCount: 0, requisitionList: [] };
}

export const oracle: Adapter = {
  ats: "oracle",
  boardUrl: (slug) => {
    const b = oracleBoard(slug);
    return b ? `https://${b.host}/hcmUI/CandidateExperience/en/sites/${b.site}/requisitions` : `https://${slug}`;
  },

  async list(slug, http) {
    const b = oracleBoard(slug);
    if (!b) return null;
    const all = await search(http, listUrl(b.host, b.site, "limit=1,offset=0"));
    if (!all) return null;
    const jobs = new Map<string, Job>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const body = await search(http, listUrl(b.host, b.site, `limit=${PAGE},offset=${page * PAGE},location=India,sortBy=POSTING_DATES_DESC`));
      const reqs = body?.requisitionList ?? [];
      for (const r of reqs) {
        const j = oracleJob(slug, r);
        if (j) jobs.set(j.id, j);
      }
      if (reqs.length < PAGE || (page + 1) * PAGE >= (body?.TotalJobsCount ?? 0)) break;
    }
    return { company: null, total: all.TotalJobsCount ?? jobs.size, jobs: [...jobs.values()] };
  },

  async get(slug, jobId, http) {
    const b = oracleBoard(slug);
    if (!b) return null;
    const r = await http.request(
      `${api(b.host)}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${enc(jobId)}%22,siteNumber=${b.site}`,
    );
    if (r.status === 404) return null;
    const hit = need<{ items?: OracleReq[] }>(r).items?.[0];
    return hit ? oracleJob(slug, hit) : null;
  },

  async complete(job, http) {
    const full = await oracle.get(job.slug, job.id.split(":").slice(2).join(":"), http);
    // The list's posting date is the one Oracle's own pages show.
    return full ? { ...full, published_at: job.published_at ?? full.published_at } : job;
  },
};
