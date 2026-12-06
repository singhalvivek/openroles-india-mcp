import { isGzip, result, type Http, type HttpInit, type HttpResult } from "../src/http.ts";
import type { Job } from "../src/types.ts";

/** An answer with response headers, or a body of bytes (a gzip file): for routes that need more than a status and a body. */
export class Answer {
  constructor(
    readonly status: number,
    readonly body: string | Uint8Array,
    readonly headers: Record<string, string> = {},
  ) {}
}

type Route = unknown | ((init: HttpInit) => unknown);

/** Answers from a table of URL → body (or [status, body], or an Answer); anything else is a 404. */
export class FakeHttp implements Http {
  calls: string[] = [];
  /** Each request's init, in the order of calls (headers sent, for conditional requests). */
  inits: HttpInit[] = [];
  constructor(public routes: Record<string, Route> = {}) {}
  async request(url: string, init: HttpInit = {}): Promise<HttpResult> {
    this.calls.push(url);
    this.inits.push(init);
    const r = this.routes[url];
    if (r === undefined) return result(404, "not found", url);
    const v = typeof r === "function" ? (r as (i: HttpInit) => unknown)(init) : r;
    if (v instanceof Answer) {
      const text = typeof v.body === "string" ? v.body : new TextDecoder().decode(v.body);
      const bytes = typeof v.body !== "string" && isGzip(v.body) ? { bytes: v.body } : {};
      return result(v.status, text, url, { headers: v.headers, ...bytes });
    }
    if (Array.isArray(v) && typeof v[0] === "number" && v.length === 2) return result(v[0], typeof v[1] === "string" ? v[1] : JSON.stringify(v[1]), url);
    return result(200, typeof v === "string" ? v : JSON.stringify(v), url);
  }
}

export function job(over: Partial<Job> & { id: string }): Job {
  const [ats, slug] = over.id.split(":");
  return {
    ats: ats as Job["ats"],
    slug: slug!,
    company: "Acme",
    title: "Backend Engineer",
    location: "Bengaluru, India",
    cities: ["Bengaluru"],
    remote: false,
    workplace: "onsite",
    employment_type: null,
    department: null,
    seniority: null,
    experience_min: 2,
    experience_max: 4,
    salary: null,
    published_at: "2026-11-20T00:00:00.000Z",
    url: `https://example.com/${over.id}`,
    apply_url: `https://example.com/${over.id}/apply`,
    description: "Build Java services. 2-4 years of experience.",
    ...over,
  };
}
