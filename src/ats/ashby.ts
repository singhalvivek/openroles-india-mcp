import type { Http } from "../http.ts";
import { placeOf } from "../india.ts";
import { experienceFrom, htmlToText, iso, workplaceOf } from "../text.ts";
import type { Adapter, FormQuestion, Job } from "../types.ts";
import { enc, need, questionType, unique } from "./common.ts";

const API = "https://api.ashbyhq.com/posting-api/job-board";
// Ashby's public posting API has no form questions; this is the endpoint its own job pages read them from.
const GRAPHQL = "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting";
const FORM_QUERY =
  "query ApiJobPosting($organizationHostedJobsPageName: String!, $jobPostingId: String!) { jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) { id applicationForm { sections { fieldEntries { ... on FormFieldEntry { isRequired descriptionHtml field } } } } } }";

interface AshbyJob {
  id: string;
  title: string;
  isListed?: boolean;
  location?: string | null;
  secondaryLocations?: { location?: string | null }[];
  address?: { postalAddress?: { addressLocality?: string; addressRegion?: string; addressCountry?: string } } | null;
  isRemote?: boolean;
  workplaceType?: string | null;
  employmentType?: string | null;
  department?: string | null;
  team?: string | null;
  publishedAt?: string | null;
  jobUrl: string;
  applyUrl?: string;
  descriptionPlain?: string | null;
  descriptionHtml?: string | null;
  compensation?: { scrapeableCompensationSalarySummary?: string | null; compensationTierSummary?: string | null } | null;
}

interface AshbyEntry {
  isRequired?: boolean;
  descriptionHtml?: string | null;
  field?: { title?: string; type?: string; isDeactivated?: boolean; selectableValues?: { label?: string }[] } | null;
}

export function ashbyJob(slug: string, x: AshbyJob): Job | null {
  if (x.isListed === false) return null;
  const a = x.address?.postalAddress;
  const location = unique([x.location, ...(x.secondaryLocations ?? []).map((l) => l.location)]).join("; ");
  const place = placeOf(unique([location, a?.addressLocality, a?.addressRegion, a?.addressCountry]).join(", "));
  if (!place.india) return null;
  const description = x.descriptionPlain?.trim() || htmlToText(x.descriptionHtml);
  const exp = experienceFrom(description);
  const comp = x.compensation;
  return {
    id: `ashby:${slug}:${x.id}`,
    ats: "ashby",
    slug,
    company: "",
    title: x.title.trim(),
    location,
    cities: place.cities,
    remote: place.remote || !!x.isRemote,
    workplace: workplaceOf(x.workplaceType) ?? (x.isRemote ? "remote" : null),
    employment_type: x.employmentType ?? null,
    department: x.department || x.team || null,
    seniority: null,
    experience_min: exp?.min ?? null,
    experience_max: exp?.max ?? null,
    salary: comp?.scrapeableCompensationSalarySummary || comp?.compensationTierSummary || null,
    published_at: iso(x.publishedAt),
    url: x.jobUrl,
    apply_url: x.applyUrl ?? x.jobUrl,
    description,
  };
}

async function board(slug: string, http: Http) {
  const r = await http.request(`${API}/${enc(slug)}?includeCompensation=true`);
  if (r.status === 404) return null;
  return need<{ jobs?: AshbyJob[] }>(r).jobs ?? [];
}

export const ashby: Adapter = {
  ats: "ashby",
  boardUrl: (slug) => `https://jobs.ashbyhq.com/${enc(slug)}`,

  async list(slug, http) {
    const all = await board(slug, http);
    if (!all) return null;
    return { company: null, total: all.length, jobs: all.map((j) => ashbyJob(slug, j)).filter((j): j is Job => j !== null) };
  },

  // The posting API serves whole boards only.
  async get(slug, jobId, http) {
    const hit = (await board(slug, http))?.find((j) => j.id === jobId);
    return hit ? ashbyJob(slug, hit) : null;
  },

  async form(slug, jobId, http) {
    const r = await http.request(GRAPHQL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        operationName: "ApiJobPosting",
        variables: { organizationHostedJobsPageName: slug, jobPostingId: jobId },
        query: FORM_QUERY,
      }),
    });
    const posting = need<{ data?: { jobPosting?: { applicationForm?: { sections?: { fieldEntries?: AshbyEntry[] }[] } } | null } }>(r).data?.jobPosting;
    if (!posting) return null;
    return (posting.applicationForm?.sections ?? [])
      .flatMap((s) => s.fieldEntries ?? [])
      .filter((e) => e.field?.title && !e.field.isDeactivated)
      .map((e): FormQuestion => {
        const options = (e.field!.selectableValues ?? []).map((v) => v.label ?? "").filter(Boolean);
        const help = htmlToText(e.descriptionHtml);
        return {
          label: e.field!.title!.trim(),
          required: !!e.isRequired,
          type: questionType(e.field!.type),
          ...(options.length ? { options } : {}),
          ...(help ? { help } : {}),
        };
      });
  },
};
