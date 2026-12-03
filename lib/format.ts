/**
 * Small, pure helpers shared by server pages and the client search: dates in India time, numbers in
 * Indian grouping, labels for role tags and levels, slugs. No imports from src/, so the client
 * bundle stays small.
 */

// Dates and numbers are formatted by hand rather than with Intl: the server's and the browser's ICU
// data differ between versions ("Sep" or "Sept"), and the two must render the same text.
// India time has no daylight saving, so it is UTC + 5:30 all year.
const IST_MS = 330 * 60_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const ist = (iso: string | null | undefined) => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const d = new Date(t + IST_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay(), hh: d.getUTCHours(), mm: d.getUTCMinutes() };
};
const two = (n: number) => String(n).padStart(2, "0");

/** "3 Dec" */
export const fmtDay = (iso: string | null | undefined) => {
  const p = ist(iso);
  return p ? `${p.d} ${MONTHS[p.m]}` : "";
};
/** "03 DEC", for the departure board. */
export const fmtBoardDay = (iso: string | null | undefined) => {
  const p = ist(iso);
  return p ? `${two(p.d)} ${MONTHS[p.m]!.toUpperCase()}` : "";
};
/** "Wednesday, 3 December 2026" */
export const fmtLongDay = (iso: string | null | undefined) => {
  const p = ist(iso);
  return p ? `${DAYS[p.wd]}, ${p.d} ${LONG_MONTHS[p.m]} ${p.y}` : "";
};
/** "14:30 IST" */
export const fmtTime = (iso: string | null | undefined) => {
  const p = ist(iso);
  return p ? `${two(p.hh)}:${two(p.mm)} IST` : "";
};
/** "3 Dec 2026, 14:30 IST" */
export const fmtStamp = (iso: string | null | undefined) => {
  const p = ist(iso);
  return p ? `${p.d} ${MONTHS[p.m]} ${p.y}, ${two(p.hh)}:${two(p.mm)} IST` : "";
};
/** Machine-readable form for <time dateTime>. */
export const isoOrEmpty = (iso: string | null | undefined) => (ist(iso) ? new Date(iso!).toISOString() : "");

/** Indian grouping: 15196 → "15,196"; 125000 → "1,25,000". */
export const fmtNum = (n: number | null | undefined) => {
  if (n == null || !Number.isFinite(n)) return "";
  const neg = n < 0;
  const s = String(Math.round(Math.abs(n)));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${rest ? `${rest},${last3}` : last3}`;
};

/** The date a job counts as posted: the employer's own date, else when the index first saw it. */
export const postedOf = (j: { published_at: string | null; first_seen: string }) => j.published_at ?? j.first_seen;

export const plural = (n: number, one: string, many = `${one}s`) => `${fmtNum(n)} ${n === 1 ? one : many}`;

/** Lowercase, hyphenated: "Navi Mumbai" → "navi-mumbai". */
export const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** "navi-mumbai" → "Navi Mumbai" (a fallback when the index cannot name it). */
export const unslug = (s: string) =>
  s
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** Labels for the role tags of src/extract.ts, used when the index cannot supply its own. */
export const ROLE_LABELS: Record<string, string> = {
  software: "Any software role",
  backend: "Backend",
  frontend: "Frontend",
  "full-stack": "Full stack",
  mobile: "Mobile",
  "data-engineering": "Data engineering",
  "ml-ai": "Machine learning and AI",
  "data-analytics": "Data and analytics",
  "qa-testing": "QA and testing",
  security: "Security",
  "devops-cloud": "DevOps and cloud",
  "embedded-hardware": "Embedded and hardware",
  "enterprise-apps": "Enterprise apps",
  "solutions-engineering": "Solutions and support engineering",
  "software-general": "Software, general",
  "engineering-non-software": "Engineering, non-software",
  "product-project": "Product and project management",
  design: "Design",
  "sales-bd": "Sales and business development",
  "marketing-content": "Marketing and content",
  "hr-recruiting": "HR and recruiting",
  "finance-accounting": "Finance and accounting",
  "operations-supply-chain": "Operations and supply chain",
  "customer-support": "Customer support",
  "legal-compliance": "Legal and compliance",
  "hospitality-retail": "Hospitality and retail",
  "healthcare-life-sciences": "Healthcare and life sciences",
  "education-training": "Education and training",
  "consulting-strategy": "Consulting and strategy",
  "admin-office": "Admin and office",
};
export const roleLabel = (tag: string) => ROLE_LABELS[tag] ?? unslug(tag);

export const LEVEL_LABELS: Record<string, string> = {
  intern: "Intern",
  entry: "Entry level",
  mid: "Mid level",
  senior: "Senior",
  lead: "Lead",
  manager: "Manager",
};
export const levelLabel = (l: string | null | undefined) => (l ? (LEVEL_LABELS[l] ?? unslug(l)) : "");

export const TYPE_LABELS: Record<string, string> = {
  "full-time": "Full-time",
  "part-time": "Part-time",
  contract: "Contract",
  internship: "Internship",
};
export const typeLabel = (t: string | null | undefined) => (t ? (TYPE_LABELS[t] ?? unslug(t)) : "");

export const WORKPLACE_LABELS: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On site" };
export const workplaceLabel = (w: string | null | undefined) => (w ? (WORKPLACE_LABELS[w] ?? w) : "");

/** "2–5 years" as given, else the level ("Senior"), else empty. */
export const experienceOrLevel = (j: { experience: string | null; level: string | null }) => j.experience ?? levelLabel(j.level);

/** "Bengaluru, Pune and 3 more"; a job with no named city shows its location, or "Remote" / "India". */
export const placesText = (j: { cities: string[]; location: string; workplace: string | null }, max = 2) => {
  if (j.cities.length === 0) return j.workplace === "remote" ? "Remote, India" : j.location || "India";
  const shown = j.cities.slice(0, max).join(", ");
  const more = j.cities.length - max;
  return more > 0 ? `${shown} and ${more} more` : shown;
};

/** Skills the search found in the job, read from its "why" lines ("skills required: java, sql"). */
export const skillsFromWhy = (why: string[] | undefined) => {
  const out: string[] = [];
  for (const w of why ?? []) {
    for (const part of w.split(";")) {
      const m = part.trim().match(/^skills (?:required|mentioned): (.+)$/);
      if (m?.[1]) out.push(...m[1].split(",").map((s) => s.trim()).filter(Boolean));
    }
  }
  return [...new Set(out)];
};

/**
 * A job's skills: its own list when the summary carries one (a string array, or JobView's
 * { required, … }), else what the search's "why" lines name.
 */
export const skillsOf = (j: object & { why?: string[] }, max = 6): string[] => {
  const own = (j as { skills?: unknown }).skills;
  const req = own && typeof own === "object" && !Array.isArray(own) ? (own as { required?: unknown }).required : own;
  if (Array.isArray(req)) return req.filter((s): s is string => typeof s === "string").slice(0, max);
  return skillsFromWhy(j.why).slice(0, max);
};

export const matchLabel =(m: "strong" | "partial" | undefined) => (m === "strong" ? "Strong match" : m === "partial" ? "Partial match" : "");
