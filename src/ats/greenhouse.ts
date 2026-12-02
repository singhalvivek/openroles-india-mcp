import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf } from "../text.ts";
import type { Adapter, FormQuestion, Job } from "../types.ts";
import { enc, need, questionType, unique } from "./common.ts";

const API = "https://boards-api.greenhouse.io/v1/boards";

interface GhJob {
  id: number;
  title: string;
  absolute_url: string;
  first_published?: string | null;
  updated_at?: string | null;
  company_name?: string | null;
  location?: { name?: string | null } | null;
  offices?: { name?: string | null; location?: string | null }[] | null;
  departments?: { name?: string | null }[] | null;
  metadata?: { name?: string | null; value?: unknown }[] | null;
  content?: string | null;
}

interface GhQuestion {
  label?: string;
  required?: boolean;
  description?: string | null;
  fields?: { name?: string; type?: string; values?: { label?: string }[] }[];
}

export function greenhouseJob(slug: string, x: GhJob): Job | null {
  const location = x.location?.name?.trim() ?? "";
  const place = placeOf(unique([location, ...(x.offices ?? []).map((o) => o.location ?? o.name)]).join("; "));
  if (!place.india) return null;
  const description = htmlToText(x.content);
  const exp = experienceFrom(description);
  const meta = (re: RegExp) => {
    const v = x.metadata?.find((m) => re.test(m.name ?? ""))?.value;
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  return {
    id: `greenhouse:${slug}:${x.id}`,
    ats: "greenhouse",
    slug,
    company: x.company_name?.trim() ?? "",
    title: x.title.trim(),
    location,
    cities: place.cities,
    remote: place.remote,
    workplace: workplaceOf(location) ?? workplaceOf(meta(/workplace|work type|location type|remote/i)),
    employment_type: meta(/employment|job type|contract/i),
    department: x.departments?.[0]?.name ?? null,
    seniority: meta(/seniority|career level|job level/i),
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: null,
    // first_published, never updated_at: edits made 4,271 old jobs look new in one week.
    published_at: iso(x.first_published),
    url: x.absolute_url,
    apply_url: x.absolute_url,
    description,
  };
}

export const greenhouse: Adapter = {
  ats: "greenhouse",
  boardUrl: (slug) => `https://job-boards.greenhouse.io/${enc(slug)}`,

  async list(slug, http) {
    const r = await http.request(`${API}/${enc(slug)}/jobs?content=true`);
    if (r.status === 404) return null;
    const all = need<{ jobs?: GhJob[] }>(r).jobs ?? [];
    return {
      company: all.find((j) => j.company_name)?.company_name ?? null,
      total: all.length,
      jobs: all.map((j) => greenhouseJob(slug, j)).filter((j): j is Job => j !== null),
    };
  },

  async get(slug, jobId, http) {
    const r = await http.request(`${API}/${enc(slug)}/jobs/${enc(jobId)}`);
    if (r.status === 404) return null;
    return greenhouseJob(slug, need<GhJob>(r));
  },

  async form(slug, jobId, http: Http) {
    const r = await http.request(`${API}/${enc(slug)}/jobs/${enc(jobId)}?questions=true`);
    if (r.status === 404) return null;
    const body = need<{ questions?: GhQuestion[]; location_questions?: GhQuestion[] }>(r);
    return [...(body.questions ?? []), ...(body.location_questions ?? [])]
      .filter((q) => q.label && q.fields?.[0]?.type !== "input_hidden")
      .map((q): FormQuestion => {
        const options = (q.fields ?? []).flatMap((f) => f.values ?? []).map((v) => v.label ?? "").filter(Boolean);
        const help = htmlToText(q.description);
        return {
          label: q.label!.trim(),
          required: !!q.required,
          type: questionType(q.fields?.[0]?.type),
          ...(options.length ? { options } : {}),
          ...(help ? { help } : {}),
        };
      });
  },
};
