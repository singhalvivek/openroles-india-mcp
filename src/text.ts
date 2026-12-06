import type { Workplace } from "./types.ts";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  bull: "•",
  rupee: "₹",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

/** HTML to readable plain text. Greenhouse escapes its HTML (`&lt;div&gt;`), so that is unescaped first. */
export function htmlToText(html: string | null | undefined): string {
  let s = String(html ?? "");
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|li|h[1-6]|tr|ul|ol|section)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(s)
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}- /g, "\n- ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Any date the ATSs send (ISO, epoch ms, "2026-11-20 10:00:00 UTC", "2026-11-20", Zoho's "Fri, 24 Jun 2022 12:00:00 IST") as ISO, or null. */
export function iso(v: unknown): string | null {
  if (v == null || v === "") return null;
  const d =
    typeof v === "number"
      ? new Date(v)
      : new Date(
          String(v)
            .replace(/^(\d{4}-\d\d-\d\d) (\d)/, "$1T$2")
            .replace(/ UTC$/, "Z")
            .replace(/ IST$/, " +0530"),
        );
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function workplaceOf(s: string | null | undefined): Workplace | null {
  if (!s) return null;
  if (/hybrid/i.test(s)) return "hybrid";
  if (/remote|work from home|\bwfh\b/i.test(s)) return "remote";
  if (/on-?site|in[- ]office|office/i.test(s)) return "onsite";
  return null;
}

const N = String.raw`(\d{1,2}(?:\.\d)?)`;
// No word boundary after "years": page text runs words together ("4 to 10 yearsSalary"); "yearly" is no match.
const YEARS = String.raw`(?:years?|yrs?)(?!ly)`;
const RANGE = new RegExp(String.raw`${N}\s*\+?\s*(?:-|–|—|to)\s*${N}\s*\+?\s*${YEARS}`, "gi");
const MIN = new RegExp(String.raw`${N}\s*\+?\s*${YEARS}`, "gi");
const NEAR = /experien|\bexp\b/i;

/**
 * Years of experience a description asks for: the first range ("2-4 years") or minimum
 * ("3+ years of experience") within reach of the word experience. A heuristic, so it is shown
 * as such; a company boasting "over 20 years of experience" is why minimums above 20 are ignored.
 */
export function experienceFrom(text: string): { min: number; max: number | null } | null {
  const near = (i: number) => NEAR.test(text.slice(Math.max(0, i - 60), i + 80));
  let best: { at: number; min: number; max: number | null } | null = null;
  for (const m of text.matchAll(RANGE)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a <= b && b <= 30 && near(m.index)) {
      best = { at: m.index, min: a, max: b };
      break;
    }
  }
  for (const m of text.matchAll(MIN)) {
    const a = Number(m[1]);
    if (a > 20 || !near(m.index)) continue;
    if (!best || m.index < best.at) best = { at: m.index, min: a, max: null };
    break;
  }
  return best && { min: best.min, max: best.max };
}

/**
 * Years asked for, from a field that holds only them: "2-4", "2 - 4 Years", "6 to 10+ years",
 * "4+ years", "0-1 year", "5". Null for anything else ("Fresher", "Mid level").
 */
export function yearsBand(s: string | null | undefined): { min: number; max: number | null } | null {
  const t = String(s ?? "").trim();
  const range = t.match(/^(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:-|–|to)\s*(\d{1,2}(?:\.\d)?)\s*(\+)?\s*(?:years?|yrs?)?\.?$/i);
  if (range) {
    const [a, b] = [Number(range[1]), Number(range[2])];
    // "6 to 10+ years" sets no ceiling.
    return a <= b && b <= 40 ? { min: a, max: range[3] ? null : b } : null;
  }
  const min = t.match(/^(\d{1,2}(?:\.\d)?)\s*(\+)?\s*(?:years?|yrs?)?\.?$/i);
  return min && Number(min[1]) <= 40 ? { min: Number(min[1]), max: null } : null;
}

/** "INR 20,00,000–30,00,000 per year": rupees in lakh grouping, everything else in the usual one. */
export function money(min: unknown, max: unknown, currency: unknown, period: unknown): string | null {
  const lo = Number(min);
  const hi = Number(max);
  if (!(lo > 0) && !(hi > 0)) return null;
  const cur = String(currency ?? "").toUpperCase();
  const fmt = new Intl.NumberFormat(cur === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 0 });
  const range = lo > 0 && hi > 0 && hi !== lo ? `${fmt.format(lo)}–${fmt.format(hi)}` : fmt.format(lo > 0 ? lo : hi);
  const per = String(period ?? "")
    .replace(/[-_]/g, " ")
    .replace(/\bsalary\b/i, "")
    .trim()
    .toLowerCase();
  return [cur, range, per].filter(Boolean).join(" ");
}

/** Postings that are not jobs: test entries left on live boards ("test", "Deauth Test", "do not apply"). */
export const junkTitle = (title: string): boolean =>
  /^\s*(test|testing|dummy|demo|sample)(\s+(job|posting|role|opening|position))?\s*$|\bdeauth test\b|\bdo not apply\b|\bjobreq \d+ - public\b/i.test(title);

/** A board's own name, tidied: "Careers at KKR" → "KKR", "Rubrik Job Board" → "Rubrik", "SWIGGY" → "Swiggy". */
export function companyName(name: string): string {
  const s = name
    .replace(/^\s*(careers|jobs)\s+(at|@)\s+/i, "")
    .replace(/\s+(job board|careers|jobs|careers page|hiring)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return /^[A-Z]{5,}$/.test(s) ? s[0] + s.slice(1).toLowerCase() : s;
}

/** "entry_level" → "Entry level". */
export const humanize = (s: unknown): string | null => {
  const t = String(s ?? "").trim();
  if (!t || /^not_applicable$/i.test(t)) return null;
  const w = t.replace(/[_-]+/g, " ").toLowerCase();
  return w[0]!.toUpperCase() + w.slice(1);
};
