import { jobJsonLd } from "../lib/data.ts";
import type { ResultJob } from "../lib/results.ts";
import { JsonLd } from "./JsonLd.tsx";

/**
 * schema.org JobPosting for each job listed on the page (built by src/site.ts, without the full
 * description). Kept in one place: Google asks for JobPosting on a job's own page rather than on
 * lists, so this is the switch if listing pages should stop carrying it.
 */
export const LIST_JOB_POSTINGS = true;

export function JobPostings({ jobs }: { jobs: ResultJob[] }) {
  if (!LIST_JOB_POSTINGS || jobs.length === 0) return null;
  return <JsonLd data={jobs.map((j) => jobJsonLd(j))} />;
}
