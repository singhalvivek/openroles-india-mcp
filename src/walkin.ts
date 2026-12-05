/**
 * Walk-in drives: postings that ask people to come to an office on given days, without applying
 * first. Read from the job's title and its own text (not the company's boilerplate). The label is
 * worked out from the posting as published; nothing in it is changed. Its dates are the drive's
 * days as the posting states them, so a search can tell a drive that is still ahead from one that
 * has passed while the board keeps listing it.
 */

/** "Walk-in" as a thing, not a drive: a walk-in freezer, closet or clinic, walk-in customers. */
const NOT_A_DRIVE = /\bwalk[\s-]?ins?\s+(?:closets?|coolers?|freezers?|fridges?|clinics?|tubs?|showers?|customers?|clients?|patients?|guests?|traffic|centres?|centers?|stores?|basis)\b|\bwalk\s+in\s+(?:the|their|our|your|his|her|to)\b/gi;
const IN_TITLE = /\bwalk[\s-]?ins?\b/i;
const IN_TEXT = [
  /\bwalk[\s-]?ins?\s*[-–:]?\s*(?:drives?|interviews?|recruitment|hiring|events?|days?|openings?)\b/i,
  /\b(?:interview|selection|recruitment)\s*(?:mode|type|process)?\s*[:–-]\s*walk[\s-]?in\b/i,
  /\bwalk[\s-]?in\b[^.\n]{0,80}\b(?:venue|timings?|reporting time|time\s*:|date\s*:)/i,
];

/**
 * A recruiter's duties name walk-in drives without being one ("assist with walk-in drives",
 * "campus engagement, job fairs, walk-in drives"): the words just before the mention say so.
 */
const DUTY = /\b(?:assist|help|organi[sz]|conduct|coordinat|manag|plan|support|run|handl|execut|lead|arrang|schedul|participat|sourcing|fairs?)\w*\b[^.\n]{0,60}$/i;
const isDuty = (before: string) => DUTY.test(before);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
/** A day of the month: not the start of a year ("December 2026" names no day 20). */
const DAY = "(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?";
/** "21st October 2026", "21 & 22 Nov", "21-22 Nov, 2026" (each day), "October 21, 2026", "21/10/2026", "2026-10-21". */
const DATE_PATTERNS: { re: RegExp; parts: (m: RegExpMatchArray) => { days: number[]; month: number; year: number | null } | null }[] = [
  {
    re: new RegExp(`\\b${DAY}(?:\\s*(?:&|and|,|-|–|to)\\s*${DAY})?\\s+(?:of\\s+)?${MONTH}\\.?,?\\s*(\\d{4})?`, "gi"),
    parts: (m) => ({ days: [m[1], m[2]].filter(Boolean).map(Number), month: monthOf(m[3]!), year: m[4] ? Number(m[4]) : null }),
  },
  {
    re: new RegExp(`\\b${MONTH}\\.?\\s+${DAY}(?:\\s*(?:&|and|-|–|to)\\s*${DAY})?(?:,?\\s*(\\d{4}))?`, "gi"),
    parts: (m) => ({ days: [m[2], m[3]].filter(Boolean).map(Number), month: monthOf(m[1]!), year: m[4] ? Number(m[4]) : null }),
  },
  {
    re: /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g,
    parts: (m) => ({ days: [Number(m[1])], month: Number(m[2]) - 1, year: m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]) }),
  },
  { re: /\b(\d{4})-(\d{2})-(\d{2})\b/g, parts: (m) => ({ days: [Number(m[3])], month: Number(m[2]) - 1, year: Number(m[1]) }) },
];
const NOT_DRIVE_DATE = /\b(?:join\w*|before|until|till|passed out|graduat\w*|since|batch|born|expir\w*|deadline|last date)\b[^.\n\d]{0,12}$/i;
const monthOf = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
const DAY_MS = 86_400_000;

export interface WalkIn {
  walk_in: boolean;
  /** The drive's days the posting names (YYYY-MM-DD, sorted); empty when it names none. */
  walk_in_dates: string[];
}

/** Is this posting a walk-in drive, and on which days? */
export function walkIn(title: string, ownText: string, publishedAt: string | null): WalkIn {
  const t = title.replace(NOT_A_DRIVE, " ");
  const text = ownText.replace(NOT_A_DRIVE, " ");
  const inTitle = IN_TITLE.test(t);
  const hit = IN_TEXT.map((re) => text.match(re)).find((m) => m?.index != null && !isDuty(text.slice(Math.max(0, m.index - 80), m.index)));
  if (!inTitle && !hit) return { walk_in: false, walk_in_dates: [] };
  // Dates in the title, and near the first walk-in mention in the text (the paragraph around it).
  const near = hit ? text.slice(Math.max(0, hit.index! - 200), hit.index! + 400) : "";
  return { walk_in: true, walk_in_dates: datesIn(`${title}\n${near}`, publishedAt) };
}

/** The dates a passage names, as YYYY-MM-DD. A date with no year takes the posting's; plausible ones only (from 60 days before the posting to 180 after). */
export function datesIn(passage: string, publishedAt: string | null): string[] {
  const published = publishedAt ? Date.parse(publishedAt) : NaN;
  const out = new Set<string>();
  for (const { re, parts } of DATE_PATTERNS) {
    for (const m of passage.matchAll(re)) {
      // "can join before 1st January", "passed out in 2025": not the drive's days.
      if (NOT_DRIVE_DATE.test(passage.slice(Math.max(0, m.index! - 30), m.index))) continue;
      const p = parts(m);
      if (!p || p.month < 0 || p.month > 11) continue;
      for (const day of p.days) {
        let year = p.year;
        if (year == null) {
          if (!Number.isFinite(published)) continue;
          year = new Date(published).getUTCFullYear();
          // "5th January" in a posting from December is next year's.
          if (Date.UTC(year, p.month, day) < published - 60 * DAY_MS) year++;
        }
        const d = new Date(Date.UTC(year, p.month, day));
        if (d.getUTCDate() !== day || d.getUTCMonth() !== p.month) continue;
        if (Number.isFinite(published) && (d.getTime() < published - 60 * DAY_MS || d.getTime() > published + 180 * DAY_MS)) continue;
        out.add(d.toISOString().slice(0, 10));
      }
    }
  }
  return [...out].sort();
}
