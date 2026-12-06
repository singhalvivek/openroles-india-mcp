import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf } from "../text.ts";
import type { Adapter, Job, Workplace } from "../types.ts";
import { enc, need, unique } from "./common.ts";

/**
 * Eightfold career sites (https://<company>.eightfold.ai/careers, or an employer's own domain).
 * A board is `<host>/<domain>`: the host serving the site and the company domain its API is
 * asked about (qualcomm.eightfold.ai/qualcomm.com). The search filters by location on Eightfold's
 * side, ten jobs a page; descriptions come from one call per job, fetched once. robots.txt allows
 * /api/pcsx. Eightfold limits the rate tightly, so FetchHttp reads it one request at a time.
 */
const MAX_PAGES = 100;

interface EfPosition {
  id: number | string;
  name: string;
  locations?: string[] | null;
  standardizedLocations?: string[] | null;
  postedTs?: number | null;
  department?: string | null;
  workLocationOption?: string | null;
  positionUrl?: string | null;
  publicUrl?: string | null;
  jobDescription?: string | null;
}

interface EfAnswer<T> {
  status?: number;
  data?: T | null;
}

/** "qualcomm.eightfold.ai/qualcomm.com" → its host and domain, or null. */
export function eightfoldBoard(slug: string): { host: string; domain: string } | null {
  const m = slug.match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i);
  return m ? { host: m[1]!.toLowerCase(), domain: m[2]!.toLowerCase() } : null;
}

const WORKPLACE: Record<string, Workplace> = { onsite: "onsite", remote: "remote", hybrid: "hybrid" };

export function eightfoldJob(slug: string, x: EfPosition): Job | null {
  const b = eightfoldBoard(slug);
  if (!b || x.id == null || !x.name) return null;
  // Each location comes as written and standardized ("Hyderabad, TS, IN"); the standard one decides.
  const written = x.locations ?? [];
  const india = (x.standardizedLocations?.length ? x.standardizedLocations : written)
    .map((s, i) => ({ text: written[i] || s, india: /,\s*IN$/.test(s) || placeOf(s).india }))
    .filter((l) => l.india);
  if (!india.length) return null;
  const location = unique(india.map((l) => l.text)).join("; ");
  const place = placeOf(location, "IN");
  const description = htmlToText(x.jobDescription);
  const exp = description ? experienceFrom(description) : null;
  const option = WORKPLACE[String(x.workLocationOption ?? "").toLowerCase()] ?? null;
  const url = x.publicUrl || `https://${b.host}${x.positionUrl || `/careers/job/${enc(String(x.id))}`}`;
  return {
    id: `eightfold:${slug}:${x.id}`,
    ats: "eightfold",
    slug,
    company: "",
    title: x.name.trim(),
    location,
    cities: place.cities,
    remote: place.remote || option === "remote",
    workplace: option ?? workplaceOf(location),
    employment_type: null,
    department: x.department?.trim() || null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    // Seconds since 1970.
    published_at: x.postedTs ? iso(x.postedTs * 1000) : null,
    url,
    apply_url: url,
    description,
  };
}

const searchUrl = (host: string, domain: string, extra: string) => `https://${host}/api/pcsx/search?domain=${enc(domain)}${extra}`;

export const eightfold: Adapter = {
  ats: "eightfold",
  boardUrl: (slug) => {
    const b = eightfoldBoard(slug);
    return b ? `https://${b.host}/careers?domain=${enc(b.domain)}` : `https://${slug}`;
  },

  async list(slug, http) {
    const b = eightfoldBoard(slug);
    if (!b) return null;
    // A domain the host does not serve answers 404.
    const first = await http.request(searchUrl(b.host, b.domain, "&start=0"));
    if (first.status === 404) return null;
    const total = need<EfAnswer<{ count?: number }>>(first).data?.count ?? 0;
    const jobs = new Map<string, Job>();
    for (let page = 0, start = 0; page < MAX_PAGES; page++) {
      const body = need<EfAnswer<{ count?: number; positions?: EfPosition[] }>>(
        await http.request(searchUrl(b.host, b.domain, `&location=India&start=${start}&sort_by=timestamp`)),
      ).data;
      const positions = body?.positions ?? [];
      for (const p of positions) {
        const j = eightfoldJob(slug, p);
        if (j) jobs.set(j.id, j);
      }
      start += positions.length;
      if (!positions.length || start >= (body?.count ?? 0)) break;
    }
    return { company: null, total, jobs: [...jobs.values()] };
  },

  async get(slug, jobId, http) {
    const b = eightfoldBoard(slug);
    if (!b) return null;
    const r = await http.request(`https://${b.host}/api/pcsx/position_details?position_id=${enc(jobId)}&domain=${enc(b.domain)}`);
    if (r.status === 404 || r.status === 400) return null;
    const p = need<EfAnswer<EfPosition>>(r).data;
    return p ? eightfoldJob(slug, p) : null;
  },

  async complete(job, http) {
    return (await eightfold.get(job.slug, job.id.split(":").slice(2).join(":"), http)) ?? job;
  },
};
