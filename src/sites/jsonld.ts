/**
 * schema.org JobPosting data, as employers' career sites publish it for search engines (Google for
 * Jobs needs it): every JobPosting in a page's `<script type="application/ld+json">` blocks, read
 * into a Job. Sites write this data by hand or by template, so every field is read tolerantly: one
 * object or a list, a country as a code, a name or an object, a block that is not valid JSON skipped.
 */
import { unique } from "../ats/common.ts";
import { placeOf } from "../india.ts";
import { decodeEntities, experienceFrom, htmlToText, humanize, iso, money, workplaceOf } from "../text.ts";
import type { Job } from "../types.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** A text field: a string (entities decoded) or a number; anything else is empty. */
const str = (v: unknown): string => (typeof v === "string" ? decodeEntities(v).replace(/\s+/g, " ").trim() : typeof v === "number" ? String(v) : "");
/** "JobPosting", "schema:JobPosting", "https://schema.org/JobPosting", alone or in a list. */
const isPosting = (o: Obj) => list(o["@type"]).some((t) => /(?:^|[:/#])JobPosting$/.test(String(t)));

const SCRIPT = /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;

/** A block's JSON; null when it is not JSON even with comment and CDATA wrappers and raw control characters taken out. */
function parseBlock(raw: string): unknown {
  const s = raw
    .trim()
    .replace(/^<!--/, "")
    .replace(/-->$/, "")
    .replace(/^\s*(?:\/\/)?\s*<!\[CDATA\[/, "")
    .replace(/(?:\/\/)?\s*\]\]>\s*$/, "")
    .trim();
  // Templates often leave raw line breaks inside strings, which JSON forbids; as spaces they are harmless.
  for (const t of [s, s.replace(/[\u0000-\u001f]+/g, " ")]) {
    try {
      return JSON.parse(t);
    } catch {
      // try the next form
    }
  }
  return null;
}

/** Every JobPosting object in a page's JSON-LD: on its own, in a list, in @graph, or inside another object (a WebPage's mainEntity). */
export function jobPostings(html: string): Obj[] {
  const out: Obj[] = [];
  const walk = (v: unknown, depth: number): void => {
    if (depth > 8) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (!isObj(v)) return;
    if (isPosting(v)) return void out.push(v);
    for (const x of Object.values(v)) if (x && typeof x === "object") walk(x, depth + 1);
  };
  for (const m of html.matchAll(SCRIPT)) walk(parseBlock(m[1] ?? ""), 0);
  return out;
}

const INDIA = (code: string | null, text: string) => code === "IN" || code === "IND" || /\b(india|bharat)\b/i.test(text);

/** A country as the data gives it: a code ("IN"), a name ("India"), or a Country object holding either. */
function country(v: unknown): { text: string; code: string | null } {
  const s = isObj(v) ? str(v.name) || str(v.identifier) || str(v.alternateName) : str(v);
  if (/^[A-Za-z]{2,3}$/.test(s)) {
    const code = s.toUpperCase();
    return { text: code === "IN" || code === "IND" ? "India" : code, code };
  }
  return { text: s, code: null };
}

interface Where {
  text: string;
  india: boolean;
  cities: string[];
}

/**
 * One jobLocation: a Place with a PostalAddress (or an address as text), else the Place's name.
 * A country other than India settles it, so "Delhi, NY, US" is not Delhi.
 */
function where(v: unknown): Where {
  let parts: string[];
  let c: { text: string; code: string | null } = { text: "", code: null };
  if (isObj(v)) {
    const a = v.address;
    if (isObj(a)) {
      c = country(a.addressCountry);
      parts = [str(a.addressLocality), str(a.addressRegion), c.text];
    } else parts = [str(a)];
    if (!parts.some(Boolean)) parts = [str(v.name)];
  } else parts = [str(v)];
  const text = unique(parts).join(", ");
  if (c.text && !INDIA(c.code, c.text)) return { text, india: false, cities: [] };
  const p = placeOf(text, c.code);
  return { text, india: p.india, cities: p.cities };
}

/** "YEAR" → "per year", for money(). */
const per = (u: unknown) => {
  const t = str(u).toLowerCase();
  return t ? `per ${t}` : null;
};
/** "15,00,000" or 1500000 → 1500000; absent → undefined. */
const num = (v: unknown) => (v == null || v === "" ? undefined : Number(String(v).replace(/[,\s]/g, "")));

/** baseSalary: a MonetaryAmount whose value is a number or a QuantitativeValue (minValue, maxValue or value, unitText). */
function salary(v: unknown): string | null {
  for (const s of list(v)) {
    if (!isObj(s)) continue;
    const q = s.value;
    const r = isObj(q)
      ? money(num(q.minValue ?? q.value), num(q.maxValue ?? q.value), s.currency ?? q.currency, per(q.unitText ?? s.unitText))
      : money(num(q), num(q), s.currency, per(s.unitText));
    if (r) return r;
  }
  return null;
}

/** experienceRequirements: months (OccupationalExperienceRequirements) or words; else what the description says. */
function experience(v: unknown, description: string): { min: number; max: number | null } | null {
  for (const e of list(v)) {
    const months = isObj(e) ? num(e.monthsOfExperience) : undefined;
    if (months !== undefined && Number.isFinite(months) && months >= 0) return { min: Math.round((months / 12) * 10) / 10, max: null };
    const words = isObj(e) ? str(e.description) : str(e);
    const x = words ? experienceFrom(words) : null;
    if (x) return x;
  }
  return experienceFrom(description);
}

/** A date-only validThrough ("2026-12-31") lasts the whole day. */
const until = (v: unknown) => {
  const s = str(v);
  return iso(/^\d{4}-\d\d-\d\d$/.test(s) ? `${s}T23:59:59Z` : s);
};

/** The page a job is read from: its id under the site, the site's host, the page's URL, and its canonical URL where it names one. */
export interface PageRef {
  id: string;
  host: string;
  url: string;
  canonical?: string;
}

/**
 * One JobPosting as a Job, with its validThrough (ISO) so an expired posting can be dropped. job is
 * null when no location it names is in India (an office in India, or remote work open to India).
 */
export function postingJob(p: Obj, page: PageRef): { job: Job | null; validThrough: string | null } {
  const validThrough = until(p.validThrough);
  const offices = list(p.jobLocation).map(where);
  const remote = list(p.jobLocationType).some((t) => /telecommute/i.test(String(t)));
  const open = unique(list(p.applicantLocationRequirements).map((r) => (isObj(r) ? country(r).text || str(r.name) : country(r).text)));
  const remoteText = remote ? `Remote${open.length ? ` - ${open.join(", ")}` : ""}` : "";
  // Remote work counts as India only where the posting says India applicants may apply.
  const remoteIndia = remote && open.length > 0 && placeOf(open.join(", ")).india;
  const india = offices.some((o) => o.india) || remoteIndia;
  if (!india) return { job: null, validThrough };
  const location = unique([...offices.map((o) => o.text), remoteText]).join("; ");
  const description = htmlToText(typeof p.description === "string" ? p.description : "");
  const exp = experience(p.experienceRequirements, description);
  const org = p.hiringOrganization;
  return {
    job: {
      id: page.id,
      ats: "site",
      slug: page.host,
      company: isObj(org) ? str(org.name) : str(org),
      title: str(p.title) || str(p.name),
      location,
      cities: unique(offices.flatMap((o) => o.cities)),
      remote: remote || placeOf(location).remote,
      workplace: remote ? "remote" : workplaceOf(location),
      employment_type: unique(list(p.employmentType).map((t) => humanize(t))).join(", ") || null,
      department: null,
      seniority: null,
      experience_min: exp?.min ?? null,
      experience_max: exp?.max ?? null,
      salary: salary(p.baseSalary),
      published_at: iso(str(p.datePosted)),
      url: page.canonical ?? page.url,
      // The page itself: its apply button is the way in (the site's form is not read).
      apply_url: page.url,
      description,
    },
    validThrough,
  };
}

/** The page's `<link rel="canonical">` when it is on the same host; else the page's own URL. */
export function canonicalUrl(html: string, pageUrl: string): string {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel\s*=\s*["']?canonical\b/i.test(m[0])) continue;
    const h = m[0].match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    try {
      const u = new URL(decodeEntities(h?.[1] ?? h?.[2] ?? h?.[3] ?? ""), pageUrl);
      if (/^https?:$/.test(u.protocol) && u.host === new URL(pageUrl).host) return u.href;
    } catch {
      // not a URL: keep the page's own
    }
    break;
  }
  return pageUrl;
}

export interface JobPage {
  /** JobPostings with a title on the page, in India or not. */
  postings: number;
  /** The first of them located in India, as a Job; null when none is. */
  job: Job | null;
  validThrough: string | null;
}

/** What a job page's JSON-LD says: its first JobPosting in India, read with the page's canonical URL. */
export function readJobPage(html: string, page: PageRef): JobPage {
  const postings = jobPostings(html).filter((p) => str(p.title) || str(p.name));
  const ref = { ...page, canonical: canonicalUrl(html, page.url) };
  for (const p of postings) {
    const r = postingJob(p, ref);
    if (r.job) return { postings: postings.length, ...r };
  }
  return { postings: postings.length, job: null, validThrough: null };
}
