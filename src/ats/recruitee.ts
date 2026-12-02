import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, humanize, iso, money } from "../text.ts";
import type { Adapter, FormQuestion, Job } from "../types.ts";
import { need, questionType, unique } from "./common.ts";

interface RecruiteeOffer {
  id: number;
  slug: string;
  title: string;
  company_name?: string | null;
  location?: string | null;
  city?: string | null;
  country?: string | null;
  country_code?: string | null;
  locations?: { city?: string; state?: string; country?: string; country_code?: string }[];
  remote?: boolean;
  hybrid?: boolean;
  on_site?: boolean;
  employment_type_code?: string | null;
  department?: string | null;
  experience_code?: string | null;
  salary?: { min?: string | number | null; max?: string | number | null; currency?: string | null; period?: string | null } | null;
  published_at?: string | null;
  created_at?: string | null;
  careers_url: string;
  careers_apply_url?: string;
  description?: string | null;
  requirements?: string | null;
  options_cv?: string;
  options_cover_letter?: string;
  options_phone?: string;
  options_photo?: string;
  open_questions?: { body?: string; required?: boolean; kind?: string; open_question_options?: { body?: string }[] }[];
}

const host = (slug: string) => `https://${slug.toLowerCase().replace(/[^a-z0-9-]/g, "")}.recruitee.com`;

export function recruiteeJob(slug: string, x: RecruiteeOffer): Job | null {
  const locs = x.locations ?? [];
  const location = x.location?.trim() || unique(locs.map((l) => unique([l.city, l.state, l.country]).join(", "))).join("; ");
  const code = x.country_code || locs.find((l) => l.country_code)?.country_code;
  const place = placeOf(unique([location, x.city, x.country]).join(", "), code);
  if (!place.india) return null;
  const description = [htmlToText(x.description), htmlToText(x.requirements)].filter(Boolean).join("\n\n");
  const exp = experienceFrom(description);
  const s = x.salary;
  return {
    id: `recruitee:${slug}:${x.id}`,
    ats: "recruitee",
    slug,
    company: x.company_name?.trim() ?? "",
    title: x.title.trim(),
    location,
    cities: place.cities,
    remote: place.remote || !!x.remote,
    workplace: x.remote ? "remote" : x.hybrid ? "hybrid" : x.on_site ? "onsite" : null,
    employment_type: humanize(x.employment_type_code),
    department: x.department || null,
    seniority: humanize(x.experience_code),
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: s ? money(s.min, s.max, s.currency, s.period) : null,
    published_at: iso(x.published_at ?? x.created_at),
    url: x.careers_url,
    apply_url: x.careers_apply_url ?? x.careers_url,
    description,
  };
}

async function offers(slug: string, http: Http) {
  const r = await http.request(`${host(slug)}/api/offers/`);
  if (r.status === 404) return null;
  return need<{ offers?: RecruiteeOffer[] }>(r).offers ?? [];
}

/** A job id is the offer's number; the offer's slug from a careers link works too. */
const find = (all: RecruiteeOffer[] | null, jobId: string) => all?.find((o) => String(o.id) === jobId || o.slug === jobId);

export const recruitee: Adapter = {
  ats: "recruitee",
  boardUrl: (slug) => `${host(slug)}/`,

  async list(slug, http) {
    const all = await offers(slug, http);
    if (!all) return null;
    return {
      company: all.find((o) => o.company_name)?.company_name ?? null,
      total: all.length,
      jobs: all.map((o) => recruiteeJob(slug, o)).filter((j): j is Job => j !== null),
    };
  },

  async get(slug, jobId, http) {
    const hit = find(await offers(slug, http), jobId);
    return hit ? recruiteeJob(slug, hit) : null;
  },

  async form(slug, jobId, http) {
    const o = find(await offers(slug, http), jobId);
    if (!o) return null;
    const standard: [string, string | undefined, string][] = [
      ["CV / resume", o.options_cv, "file"],
      ["Cover letter", o.options_cover_letter, "file"],
      ["Phone", o.options_phone, "phone"],
      ["Photo", o.options_photo, "file"],
    ];
    const asked: FormQuestion[] = standard
      .filter(([, opt]) => opt && opt !== "off")
      .map(([label, opt, type]) => ({ label, required: opt === "required", type }));
    for (const q of o.open_questions ?? []) {
      const label = htmlToText(q.body);
      if (!label) continue;
      const options = (q.open_question_options ?? []).map((v) => htmlToText(v.body)).filter(Boolean);
      asked.push({
        label,
        required: !!q.required,
        type: q.kind === "text" ? "long_text" : questionType(q.kind),
        ...(options.length ? { options } : {}),
      });
    }
    return asked;
  },
};
