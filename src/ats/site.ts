import { HttpError, type Http, type HttpResult } from "../http.ts";
import { readJobPage } from "../sites/jsonld.ts";
import type { Adapter, Job } from "../types.ts";

/**
 * Employers' own career sites, as one "ATS": a board is a site's host, a job is one of its pages
 * carrying schema.org JobPosting data. Sites have no list to read: `npm run sites` (src/sites/)
 * finds their job pages through their sitemaps. This adapter reads one page, for get_job.
 */

/** What a site's pages are asked for: HTML, as a browser would. */
export const HTML_ACCEPT = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8";

/**
 * A page's job id under its site: its path and query without the leading slash, any ":" encoded
 * (ids are split on ":"). "https://careers.acme.com/jobs/123?loc=blr" → "jobs/123?loc=blr". Null
 * for a page on another host, or the site's root.
 */
export function siteJobId(host: string, pageUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(pageUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.host.toLowerCase() !== host.toLowerCase()) return null;
  return `${u.pathname}${u.search}`.slice(1).replace(/:/g, "%3A") || null;
}

export const sitePageUrl = (host: string, jobId: string) => `https://${host}/${jobId}`;

/**
 * A bot challenge or captcha in place of the page (Cloudflare's "Just a moment...", "Attention
 * Required!"). Checked only on an answer with no data. A page answered 200 counts only by its
 * title: ordinary pages carry captcha scripts on their forms, and Cloudflare adds its challenge
 * script to pages it lets through.
 */
export function challengePage(text: string, status: number): boolean {
  if (/<title[^>]*>[^<]*(just a moment|attention required|access denied|are you a robot|security check|captcha|human verification|verifying you are human)/i.test(text)) return true;
  return status !== 200 && /captcha|cf-chl|challenge-platform/i.test(text);
}

/** Why an answer means the site refuses us (403, 429, or a challenge with no data), or null. */
export function refusalOf(r: HttpResult, hasData: boolean): string | null {
  if (r.status === 403 || r.status === 429) return `HTTP ${r.status} on ${r.url}`;
  if (!hasData && challengePage(r.text, r.status)) return `a bot challenge on ${r.url} (HTTP ${r.status})`;
  return null;
}

export type PageOutcome =
  | { kind: "job"; job: Job; validThrough: string | null }
  | { kind: "expired"; job: Job; validThrough: string }
  | { kind: "not_india" | "not_jobposting" | "gone" }
  | { kind: "refused"; why: string };

/**
 * One job page, read: a job in India; one past its validThrough; a page whose postings are all
 * outside India, or with none (a closed job often redirects to a list); gone (404, 410); or a
 * refusal, which ends the site's pass. Any other failure throws, so a page that could not be read
 * is never taken for a closed job.
 */
export async function readSitePage(host: string, url: string, http: Http, now: Date = new Date()): Promise<PageOutcome> {
  const jobId = siteJobId(host, url);
  if (!jobId) throw new Error(`not a page of ${host}: ${url}`);
  const r = await http.request(url, { headers: { accept: HTML_ACCEPT } });
  if (r.status === 404 || r.status === 410) return { kind: "gone" };
  const page = r.status === 200 ? readJobPage(r.text, { id: `site:${host}:${jobId}`, host, url }) : null;
  const refused = refusalOf(r, !!page?.postings);
  if (refused) return { kind: "refused", why: refused };
  if (!page) throw new HttpError(`HTTP ${r.status} from ${url}`, url, String(r.status));
  if (!page.postings) return { kind: "not_jobposting" };
  if (!page.job) return { kind: "not_india" };
  if (page.validThrough && Date.parse(page.validThrough) < now.getTime()) return { kind: "expired", job: page.job, validThrough: page.validThrough };
  return { kind: "job", job: page.job, validThrough: page.validThrough };
}

export const site: Adapter = {
  ats: "site",
  boardUrl: (host) => `https://${host}/`,

  async list(host) {
    throw new Error(`${host} is a career site: its jobs are read through its sitemaps by \`npm run sites\` (data/sites.json), not listed as a board`);
  },

  async get(host, jobId, http) {
    const o = await readSitePage(host, sitePageUrl(host, jobId), http);
    if (o.kind === "refused") throw new HttpError(`the site refused the read: ${o.why}`, sitePageUrl(host, jobId), "refused");
    return o.kind === "job" ? o.job : null;
  },
};
