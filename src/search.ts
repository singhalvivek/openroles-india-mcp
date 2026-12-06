/**
 * Job search over the jobs table, built on the fields src/extract.ts works out when a job is saved.
 *
 * - Words match anywhere in the job's own text, but count more in the title than in the skills,
 *   more in the skills than in the requirements, and more there than in the rest; company
 *   boilerplate is not searched. Every word counts: a job matching more of them ranks higher, and
 *   one matching some of them is still found (no "every word must appear").
 * - Filters: role (with near roles as partial matches), skills, level, experience, city, remote,
 *   employment type, company, ATS, posted within N days (30 by default).
 * - Every result is a strong or a partial match, with why; strong ones come first.
 * - Repeats of one opening (same company, same title apart from codes and places) show once, with
 *   all their cities.
 * - A city search with few strong matches also counts strong matches in other cities.
 *
 * Scored by `npm run eval`; keep a change only if the score holds or rises.
 */
import type { Db, Row } from "./db.ts";
import { SKILL_ALIASES, SKILL_NAMES, UMBRELLA, type Level } from "./extract.ts";
import { canonicalCity } from "./india.ts";
import type { AtsId, Workplace } from "./types.ts";

export const DEFAULT_POSTED_WITHIN_DAYS = 30;
/** Words and phrases of a query that count; the rest are ignored, with a note. */
export const MAX_TERMS = 12;

export interface SearchFilter {
  query?: string;
  role?: string | string[];
  skills?: string[];
  level?: Level | Level[];
  employment_type?: string;
  /** One city or several (a job in any of them); none: all of India. */
  city?: string | string[];
  remote?: boolean;
  /** true: walk-in drives whose days are ahead or not stated; false: no walk-in drives. */
  walk_in?: boolean;
  company?: string;
  ats?: AtsId;
  /** 30 by default. */
  posted_within_days?: number;
  max_experience_years?: number;
  /** A floor: jobs below it (entry level, internships, or asking at most fewer years) are partial. */
  min_experience_years?: number;
  include_closed?: boolean;
  /** Only strong matches. */
  strong_only?: boolean;
  /** relevance by default when anything but place and date narrows the search, else newest. */
  sort?: "relevance" | "newest";
  limit?: number;
  offset?: number;
}

export interface JobSummary {
  id: string;
  title: string;
  company: string;
  location: string;
  cities: string[];
  workplace: Workplace | null;
  employment_type: string | null;
  level: Level | null;
  experience: string | null;
  roles: string[];
  salary: string | null;
  published_at: string | null;
  first_seen: string;
  closed_at: string | null;
  url: string;
  apply_url: string;
  /** The start of the job's own text, without the company's boilerplate. */
  snippet: string;
  /**
   * A walk-in drive (come to the office on given days, no application first): the days the
   * posting names (YYYY-MM-DD; empty when it names none), and whether the last of them is behind
   * us (India time) while the board still lists the job. Null for any other job.
   */
  walk_in: { dates: string[]; passed: boolean } | null;
}

export interface SearchHit extends JobSummary {
  match: "strong" | "partial";
  why: string[];
  /** Listings of this one opening (the same job posted for several cities), folded into this result. */
  openings: number;
}

export interface SearchResult {
  /** Jobs matching, before repeats are folded. */
  total: number;
  /** Distinct openings among the best-ranked 400 jobs. */
  openings: number;
  strong: number;
  jobs: SearchHit[];
  /** For a city search with fewer than 3 strong matches: where else the same search matches strongly. */
  similar_in_other_cities: { city: string; openings: number }[];
  notes?: string[];
}

/** A search's words and "quoted phrases"; OR, AND and NOT are dropped, since every term counts. */
export function terms(q: string | undefined): string[] {
  return (q?.match(/"[^"]+"|\S+/g) ?? []).map((t) => t.replace(/"/g, "").trim()).filter((t) => t && !/^(or|and|not)$/i.test(t));
}

/** Levels whose jobs usually ask for no more than this many years: used when a job states none. */
function levelsWithin(years: number): Level[] {
  if (years <= 1) return ["intern", "entry"];
  if (years <= 4) return ["entry", "mid"];
  if (years <= 7) return ["entry", "mid", "senior"];
  return ["entry", "mid", "senior", "lead", "manager"];
}

const list = <T>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const DAY = 86_400_000;
/** A moment as an SQL literal: built from a Date, so it is safe to inline. */
const at = (d: Date) => `'${d.toISOString()}'::timestamptz`;
export const isoOf = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
export const experienceText = (min: unknown, max: unknown) => (min == null ? null : max != null ? `${min}–${max} years` : `${min}+ years`);

const BASE_COLUMNS =
  "id, title, company, location, cities, workplace, employment_type, level, exp_min, exp_max, roles, salary, published_at, first_seen, closed_at, url, apply_url, preview";
/** Today in India, as an SQL date. */
const todayIn = (now: Date) => `(${at(now)} at time zone 'Asia/Kolkata')::date`;
/** A walk-in drive whose last named day is behind us. */
const drivePassed = (now: Date) => `(cardinality(walk_in_dates) > 0 and walk_in_dates[cardinality(walk_in_dates)] < ${todayIn(now)})`;

/**
 * The columns a summary needs, as selected from jobs. walkIn: whether the table has the walk-in
 * columns yet (Store.walkIn); without them every job reads as no walk-in.
 */
export function summaryColumns(walkIn: boolean, now: Date): string {
  return walkIn
    ? `${BASE_COLUMNS}, walk_in, walk_in_dates::text[] as walk_in_dates, ${drivePassed(now)} as walk_in_passed`
    : `${BASE_COLUMNS}, false as walk_in, '{}'::text[] as walk_in_dates, false as walk_in_passed`;
}

/** The walk_in filter: true, drives whose days are ahead or not stated; false, every other job. */
export function walkInFilter(want: boolean, walkIn: boolean, now: Date): string {
  if (!walkIn) return want ? "false" : "true";
  return want ? `(walk_in and not ${drivePassed(now)})` : "not walk_in";
}

export function summary(r: Row): JobSummary {
  return {
    id: String(r.id),
    title: String(r.title),
    company: String(r.company),
    location: String(r.location),
    cities: (r.cities as string[]) ?? [],
    workplace: (r.workplace as Workplace | null) ?? null,
    employment_type: (r.employment_type as string | null) ?? null,
    level: (r.level as Level | null) ?? null,
    experience: experienceText(r.exp_min, r.exp_max),
    roles: (r.roles as string[]) ?? [],
    salary: (r.salary as string | null) ?? null,
    published_at: isoOf(r.published_at),
    first_seen: isoOf(r.first_seen)!,
    closed_at: isoOf(r.closed_at),
    url: String(r.url),
    apply_url: String(r.apply_url),
    snippet: String(r.preview ?? ""),
    walk_in: r.walk_in === true ? { dates: (r.walk_in_dates as string[]) ?? [], passed: r.walk_in_passed === true } : null,
  };
}

/**
 * One city or several: a job in any of them. Known names (old ones too: Bangalore, Gurgaon) match
 * the job's cities, others its location text. None given: all of India, so no condition. known is
 * the parameter holding the cities' names when every name given is a known city (and only then:
 * a query that drops cond must not leave a location parameter unused).
 */
export function cityCondition(city: string | string[] | undefined, p: (v: unknown) => string, alias = "") {
  const names = [...new Set((Array.isArray(city) ? city : city ? [city] : []).map((c) => c.trim()).filter(Boolean))];
  const canon = [...new Set(names.map(canonicalCity).filter((c): c is string => c !== null))];
  const other = names.filter((c) => canonicalCity(c) === null);
  const known = canon.length ? `${p(canon)}::text[]` : null;
  const parts = [
    ...(known ? [`${alias}cities && ${known}`] : []),
    ...(other.length ? [`${alias}location ilike any (${p(other.map((c) => `%${c}%`))}::text[])`] : []),
  ];
  return { cond: parts.length ? (parts.length > 1 ? `(${parts.join(" or ")})` : parts[0]!) : null, known: other.length ? null : known };
}

/** The filters shared by search and new_jobs_since: where-conditions and their parameters. */
export function placeFilters(f: Pick<SearchFilter, "city" | "remote" | "company" | "ats">, p: (v: unknown) => string) {
  const where: string[] = [];
  const { cond: cityFilter, known: cityParam } = cityCondition(f.city, p);
  if (cityFilter) where.push(cityFilter);
  if (f.remote === true) where.push(`workplace = 'remote'`);
  if (f.remote === false) where.push(`coalesce(workplace, '') <> 'remote'`);
  if (f.company) {
    const c = f.company.trim();
    where.push(`(company ilike ${p(`%${c}%`)}::text or slug = ${p(c.toLowerCase())}::text)`);
  }
  if (f.ats) where.push(f.ats === "lever" ? `ats in ('lever', 'lever-eu')` : `ats = ${p(f.ats)}::text`);
  return { where, cityFilter, cityParam };
}

export async function search(db: Db, f: SearchFilter, now: Date, opts: { walkIn?: boolean } = {}): Promise<SearchResult> {
  const walkIn = opts.walkIn ?? true;
  const params: unknown[] = [];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  const notes: string[] = [];
  const posted = `coalesce(published_at, first_seen)`;
  const days = f.posted_within_days ?? DEFAULT_POSTED_WITHIN_DAYS;
  const where = [`${posted} >= ${at(new Date(now.getTime() - days * DAY))}`];
  if (!f.include_closed) where.push("closed_at is null");
  const place = placeFilters(f, p);
  where.push(...place.where);
  if (f.employment_type) where.push(`employment_type = ${p(f.employment_type)}::text`);
  if (f.walk_in != null) where.push(walkInFilter(f.walk_in, walkIn, now));
  const parts: [score: string, strong: string, why: string][] = [];

  // Level: the title's level, and stated years that fit it (an "Associate" asking for 3+ years is
  // not entry level). One year outside the band is partial.
  const levels = list(f.level);
  if (levels.length) {
    const BAND: Record<Level, [number, number]> = { intern: [0, 1], entry: [0, 1], mid: [1, 5], senior: [3, 30], lead: [5, 30], manager: [0, 30] };
    const lo = Math.min(...levels.map((l) => BAND[l]?.[0] ?? 0));
    const hi = Math.max(...levels.map((l) => BAND[l]?.[1] ?? 30));
    const L = `${p(levels)}::text[]`;
    where.push(`level = any(${L}) and (exp_min is null or exp_min between ${lo - 1} and ${hi + 1})`);
    parts.push([
      `case when exp_min is null or exp_min between ${lo} and ${hi} then 1 else 0.5 end`,
      `(exp_min is null or exp_min between ${lo} and ${hi})`,
      `'level ' || level || coalesce(', ' || exp_min || '+ years', '')`,
    ]);
  }

  // Role: the role itself (or an umbrella's own roles) is strong; near roles are partial.
  const roleNames = list(f.role);
  if (roleNames.length) {
    const strong = roleNames.flatMap((r) => UMBRELLA[r]?.strong ?? [r]);
    const partial = roleNames.flatMap((r) => UMBRELLA[r]?.partial ?? []);
    const s = `${p(strong)}::text[]`;
    const pa = `${p(partial)}::text[]`;
    where.push(`(roles && ${s} or related_roles && ${s} or roles && ${pa})`);
    parts.push([
      `case when roles && ${s} then 1 else 0.5 end`,
      `roles && ${s}`,
      `case when roles && ${s} then 'role: ' || array_to_string(roles, ', ') else 'near role: ' || array_to_string(roles, ', ') end`,
    ]);
  }

  // Skills: any of them; required (title or requirements) counts fully, mentioned or nice-to-have
  // half. A name not on the skills list is looked for as words in the posting, the same way: in the
  // title or requirements fully, elsewhere half.
  const asked = list(f.skills).map((s) => SKILL_ALIASES[s.toLowerCase().trim()] ?? s.toLowerCase().trim());
  const skillNames = asked.filter((s) => SKILL_NAMES.includes(s));
  const unknownSkills = [...new Set(asked.filter((s) => s && !SKILL_NAMES.includes(s)))];
  if (unknownSkills.length) notes.push(`not on the skills list, so looked for as words in the posting: ${unknownSkills.join(", ")}`);
  if (asked.length) {
    const any: string[] = [];
    const score: string[] = [];
    const strongIf: string[] = [];
    const why: string[] = [];
    if (skillNames.length) {
      const sk = `${p(skillNames)}::text[]`;
      const reqSet = `array(select unnest(skills_required) intersect select unnest(${sk}::text[]))`;
      const anySet = `array(select unnest(skills) intersect select unnest(${sk}::text[]))`;
      const req = `cardinality(${reqSet})`;
      any.push(`skills && ${sk}`);
      score.push(`${req} + 0.5 * (cardinality(${anySet}) - ${req})`);
      strongIf.push(`${req} > 0`);
      why.push(`case when ${req} > 0 then 'skills required: ' || array_to_string(${reqSet}, ', ') when skills && ${sk} then 'skills mentioned: ' || array_to_string(${anySet}, ', ') end`);
    }
    for (const u of unknownSkills) {
      // The name's one parameter is also in the filter: every query of a search, the count too,
      // must use every parameter it is given.
      const name = `${p(u)}::text`;
      const q = `phraseto_tsquery('english', ${name})`;
      const required = `(title_tsv @@ ${q} or req_tsv @@ ${q})`;
      any.push(`doc @@ ${q}`);
      score.push(`case when ${required} then 1 when doc @@ ${q} then 0.5 else 0 end`);
      strongIf.push(required);
      why.push(`case when ${required} then ${name} || ' required' when doc @@ ${q} then ${name} || ' mentioned' end`);
    }
    where.push(any.length > 1 ? `(${any.join(" or ")})` : any[0]!);
    parts.push([
      `(${score.join(" + ")})::float / ${skillNames.length + unknownSkills.length}`,
      strongIf.length > 1 ? `(${strongIf.join(" or ")})` : strongIf[0]!,
      why.length > 1 ? `concat_ws('; ', ${why.join(", ")})` : why[0]!,
    ]);
  }

  // Experience: a stated minimum within the limit is strong, one year over is partial; with none
  // stated, the level decides (unknown level: partial). Internships only for 0 years, as partial.
  if (f.max_experience_years != null) {
    const x = Number(f.max_experience_years);
    const lv = `${p(levelsWithin(x))}::text[]`;
    const X = `${p(x)}::float`;
    where.push(`(exp_min <= ${X} + 1 or (exp_min is null and (level is null or level = any(${lv}))))`);
    if (x >= 1) where.push(`coalesce(employment_type, '') <> 'internship'`);
    parts.push([
      `case when exp_min <= ${X} then 1 when exp_min is null and level is not null and coalesce(employment_type, '') <> 'internship' then 0.8 else 0.5 end`,
      `(exp_min <= ${X} or (exp_min is null and level is not null and coalesce(employment_type, '') <> 'internship'))`,
      `case when exp_min is not null then 'experience ' || exp_min || coalesce('–' || exp_max, '+') || ' years' else 'experience not stated; level ' || coalesce(level, 'unknown') end`,
    ]);
  }

  // A floor, for a person who rules out jobs below them ("2+ years, no fresher roles"): a job
  // asking at most fewer years than the floor, or entry level or an internship from a floor of 1,
  // is partial. Still shown, after the close matches: "up to 3 years" alone keeps entry jobs strong.
  if (f.min_experience_years != null && f.min_experience_years > 0) {
    // Inlined (a checked number): a parameter used only in the ranking would be one the count query does not use.
    const m = String(Number(f.min_experience_years));
    const below = `(coalesce(level, '') in ('intern', 'entry') or coalesce(employment_type, '') = 'internship' or coalesce(exp_max < ${m}, false))`;
    parts.push([
      `case when ${below} then 0.5 else 1 end`,
      `not ${below}`,
      `case when ${below} then 'below ' || ${m} || ' years: ' || coalesce(level, '') || coalesce(' ' || exp_min || coalesce('–' || exp_max, '+') || ' years', '') else 'not below ' || ${m} || ' years' end`,
    ]);
  }

  // Words: each term's best place (title 3, skills or requirements 2, rest of own text 1), weighted
  // by how rare the term is among all jobs, so "backend" counts far more than "developer".
  const allTerms = terms(f.query);
  // With words, every query goes through the jobs_search index. Left to itself the planner reads
  // every job's text for a common word ("engineer"): about 250 MB to unpack, which took over 5 s on
  // a small server with a throttled CPU, against a tenth of the pages through the index.
  const read = <T = Record<string, unknown>>(sql: string, params?: unknown[]) =>
    allTerms.length
      ? db.tx(async (t) => {
          await t.query("set local enable_seqscan = off");
          return t.query<T>(sql, params);
        })
      : db.query<T>(sql, params);
  const ts = allTerms.slice(0, MAX_TERMS);
  if (allTerms.length > MAX_TERMS) notes.push(`only the first ${MAX_TERMS} words or phrases of the query count; ignored: ${allTerms.slice(MAX_TERMS).join(" ")}`);
  const queries: string[] = [];
  let places = "";
  if (ts.length) {
    const qs = ts.map((t) => (queries.push(`phraseto_tsquery('english', ${p(t)}::text)`), `q.q${queries.length - 1}`));
    // One count per term (subqueries, so each can use the index).
    const [df] = await read(
      `select (select count(*) from jobs) as n, ${ts.map((_, i) => `(select count(*) from jobs where doc @@ phraseto_tsquery('english', $${i + 1}::text)) as d${i}`).join(", ")}`,
      ts,
    );
    const w = qs.map((_, i) => Math.log((Number(df!.n) + 1) / (Number(df![`d${i}`]) + 1)) + 0.1);
    const wsum = w.reduce((s, x) => s + x, 0);
    where.push(`doc @@ (${qs.join(" || ")})`);
    // Each term's best place in a job, worked out once per job and stopping at the first part that
    // has it: title 3, skills or requirements 2, the rest of its own text 1, elsewhere in the job 0,
    // nowhere -1. The parts' word lists are large and stored compressed, so testing every part for
    // the score, the strong test and the why each time unpacked them many times over (5 s for a
    // common word on a small server). doc holds exactly the parts' words, so only a phrase (more
    // than one node) can be in doc and in no part: across two parts.
    places = qs
      .map(
        (q, i) =>
          `case when title_tsv @@ ${q} then 3 when req_tsv @@ ${q} then 2 when own_tsv @@ ${q} then 1 when numnode(${q}) > 1 and doc @@ ${q} then 0 else -1 end as p${i}`,
      )
      .join(", ");
    const best = qs.map((_, i) => `${w[i]!.toFixed(3)} * greatest(wp.p${i}, 0)`);
    const inTitle = qs.map((_, i) => `(wp.p${i} = 3)::int`).join(" + ");
    const matched = qs.map((_, i) => `(wp.p${i} >= 0)::int`).join(" + ");
    // A word the job asks for: in its title, or a skill it requires (title or requirements: a skill
    // only mentioned elsewhere is in skills_text too, so place 2 alone is not enough), or another
    // word under its requirements. Skill names are inlined from the fixed list: a parameter used only
    // here would be one the count query does not use.
    const asked = ts
      .map((t, i) => {
        const k = SKILL_ALIASES[t.toLowerCase()] ?? t.toLowerCase();
        return SKILL_NAMES.includes(k) ? `(wp.p${i} = 3 or '${k.replace(/'/g, "''")}' = any(skills_required))::int` : `(wp.p${i} >= 2)::int`;
      })
      .join(" + ");
    // Strong: every word is there, and one is in the title or the job asks for every one (a job
    // requiring "python", "langchain" and "fastapi" fits, titled as it may be).
    parts.push([
      `(${best.join(" + ")}) / ${(3 * wsum).toFixed(3)}`,
      `(${matched}) = ${qs.length} and ((${inTitle}) > 0 or (${asked}) = ${qs.length})`,
      `'words: ' || (${matched}) || ' of ${qs.length}, ' || (${inTitle}) || ' in title, ' || (${asked}) || ' asked for (title, required skills or requirements)'`,
    ]);
  }
  const filtered = queries.length ? `jobs, (select ${queries.map((q, i) => `${q} as q${i}`).join(", ")}) q` : "jobs";
  // offset 0 keeps the places a subquery of their own, so each is worked out once per job.
  const from = places ? `${filtered}, lateral (select ${places} offset 0) wp` : filtered;

  const score = parts.length ? `(${parts.map((x) => x[0]).join(" + ")}) / ${parts.length}` : "1";
  // coalesce: a test on a missing value (no years stated) is null, and a descending sort puts nulls
  // first, which ranked partial matches above strong ones (found 2026-12-02).
  const strong = parts.length ? `coalesce(${parts.map((x) => `(${x[1]})`).join(" and ")}, false)` : "true";
  const why = parts.length ? `array[${parts.map((x) => x[2]).join(", ")}]` : "array[]::text[]";
  const recency = `greatest(0, 1 - extract(epoch from ${at(now)} - ${posted}) / 86400 / 30)`;
  const newest = `${posted} desc, id`;
  const order = f.sort === "newest" || !parts.length ? newest : `(${strong}) desc, ${score} + 0.05 * ${recency} desc, ${newest}`;
  // strong_only: close matches alone (a feed sorted newest would otherwise lead with near roles).
  const cond = [...where, ...(f.strong_only ? [`(${strong})`] : [])].join(" and ");

  const rows = await read(
    `select ${summaryColumns(walkIn, now)}, fold_key, (${strong}) as strong, ${why} as why from ${from} where ${cond} order by ${order} limit 400`,
    params,
  );
  // The strong test may read the words' places, which only the lateral join (from) works out.
  const [count] = await read(`select count(*) as n from ${f.strong_only ? from : filtered} where ${cond}`, params);

  // Fold repeats of one opening into its best-ranked copy.
  const folded = new Map<string, { row: Row; cities: string[]; openings: number }>();
  for (const r of rows) {
    const key = String(r.fold_key);
    const g = folded.get(key);
    if (g) {
      g.openings++;
      for (const c of r.cities as string[]) if (!g.cities.includes(c)) g.cities.push(c);
    } else folded.set(key, { row: r, cities: [...(r.cities as string[])], openings: 1 });
  }
  const all = [...folded.values()];
  const offset = f.offset ?? 0;
  const jobs: SearchHit[] = all.slice(offset, offset + (f.limit ?? 20)).map((g) => ({
    ...summary(g.row),
    cities: g.cities,
    match: g.row.strong ? "strong" : "partial",
    why: (g.row.why as string[]) ?? [],
    openings: g.openings,
  }));
  const strongCount = all.filter((g) => g.row.strong).length;

  // A city search with few strong matches: the same search's strong matches in the cities not asked.
  let similar: SearchResult["similar_in_other_cities"] = [];
  if (place.cityParam && strongCount < 3) {
    const elsewhere = where.filter((w) => w !== place.cityFilter);
    const counts = await read(
      `select c as city, count(distinct fold_key) as n from ${from}, unnest(cities) c
       where ${elsewhere.join(" and ")} and (${strong}) and c <> all (${place.cityParam}) group by c order by n desc, c limit 5`,
      params,
    );
    similar = counts.map((r) => ({ city: String(r.city), openings: Number(r.n) }));
  }
  return {
    total: Number(count?.n ?? 0),
    openings: all.length,
    strong: strongCount,
    jobs,
    similar_in_other_cities: similar,
    ...(notes.length ? { notes } : {}),
  };
}
