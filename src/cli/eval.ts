/**
 * The search test set: 30 searches a person might ask for, each result judged on target (1),
 * acceptable (0.5) or not (0). Score = the judged value of the top 10, out of 10; a repeat of an
 * opening already shown higher in the same list scores 0, since it fills a slot without adding a job.
 *
 *   npm run eval                       the searches with the filters a caller would pass (eval/params-v2.json)
 *   npm run eval -- --params v1        the same searches as words, city, remote and experience only
 *   npm run eval -- --save <label>     also writes eval/results/<label>.json, to compare later runs with
 *   npm run eval -- --freeze <index.db>  (once) freezes the jobs the verdicts were given on, from the
 *                                      round-1 SQLite snapshot, into data/eval/jobs.json.gz
 *
 * The jobs are frozen, and "now" is fixed to when the verdicts were given, so every run searches the
 * same jobs: a score moves only when the rules (src/extract.ts) or the search (src/search.ts) do.
 * Each run loads the frozen jobs into an in-memory Postgres (PGlite) through the same code a refresh
 * uses, then searches them. Verdicts: eval/verdicts/maintainer.json takes precedence over the judges'
 * files. A result nobody has judged takes the verdict given to another copy of the same opening
 * (same fold key) in the same search; else it scores 0 and is listed at the end, to be judged.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { ROOT } from "../config.ts";
import { boardKey, commonBoilerplate } from "../extract.ts";
import type { SearchFilter, SearchResult } from "../search.ts";
import { Store } from "../store.ts";
import type { Job } from "../types.ts";

const EVAL = resolve(ROOT, "eval");
const FROZEN = resolve(ROOT, "data", "eval", "jobs.json.gz");

interface Case {
  id: string;
  group: string;
  ask: string;
  params: SearchFilter;
  target: string;
}
const suite = JSON.parse(readFileSync(resolve(EVAL, "tests.json"), "utf8")) as { now: string; cases: Case[] };
/** When the verdicts were given: the 90-day window of frozen jobs and the 30 days searched count back from it. */
/** The window the jobs were frozen with (the index kept 90 days then). */
const FROZEN_DAYS = 90;
const NOW = new Date(suite.now);

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

if (opt("freeze")) {
  await freeze(opt("freeze")!);
  process.exit(0);
}

/** The round-1 SQLite snapshot's open jobs posted in the 90 days before NOW, as the store reads them. */
async function freeze(path: string) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path, { readOnly: true });
  const from = new Date(NOW.getTime() - FROZEN_DAYS * 86_400_000).toISOString();
  const rows = db.prepare(`select * from jobs where closed_at is null and published_at >= ? order by id`).all(from) as Record<string, unknown>[];
  const jobs: Job[] = rows.map((r) => ({
    id: String(r.id),
    ats: r.ats as Job["ats"],
    slug: String(r.slug),
    company: String(r.company),
    title: String(r.title),
    location: String(r.location),
    cities: String(r.cities ?? "").split("|").filter(Boolean),
    remote: r.remote === 1,
    workplace: (r.workplace as Job["workplace"]) ?? null,
    employment_type: (r.employment_type as string | null) ?? null,
    department: (r.department as string | null) ?? null,
    seniority: (r.seniority as string | null) ?? null,
    experience_min: (r.experience_min as number | null) ?? null,
    experience_max: (r.experience_max as number | null) ?? null,
    salary: (r.salary as string | null) ?? null,
    published_at: (r.published_at as string | null) ?? null,
    url: String(r.url),
    apply_url: String(r.apply_url),
    description: String(r.description),
  }));
  mkdirSync(dirname(FROZEN), { recursive: true });
  writeFileSync(FROZEN, gzipSync(JSON.stringify({ frozen_from: path, now: suite.now, jobs })));
  console.log(`froze ${jobs.length} jobs posted since ${from} into ${FROZEN}`);
}

async function load(): Promise<Store> {
  if (!existsSync(FROZEN)) throw new Error(`no frozen jobs at ${FROZEN}: run npm run eval -- --freeze <round-1 index.db> once`);
  const { jobs } = JSON.parse(gunzipSync(readFileSync(FROZEN)).toString("utf8")) as { jobs: Job[] };
  const store = await Store.open(":memory:", { now: () => NOW });
  const byBoard = new Map<string, Job[]>();
  for (const j of jobs) byBoard.set(boardKey(j), [...(byBoard.get(boardKey(j)) ?? []), j]);
  await store.setCommonText(commonBoilerplate(new Map([...byBoard].map(([b, js]) => [b, js.map((j) => j.description)]))));
  for (const js of byBoard.values()) await store.syncBoard({ ats: js[0]!.ats, slug: js[0]!.slug, name: js[0]!.company }, js, js.length);
  return store;
}

type Verdicts = Record<string, Record<string, number>>;
function verdicts(): { maintainer: Verdicts; judges: Verdicts } {
  const read = (f: string) => JSON.parse(readFileSync(resolve(EVAL, "verdicts", f), "utf8")) as Verdicts;
  const judges: Verdicts = {};
  for (const f of readdirSync(resolve(EVAL, "verdicts")).filter((f) => f.endsWith(".json") && f !== "maintainer.json").sort())
    for (const [c, v] of Object.entries(read(f))) if (!c.startsWith("_")) judges[c] = { ...judges[c], ...v };
  return { maintainer: read("maintainer.json"), judges };
}

const started = Date.now();
const mode = opt("params") ?? "v2";
const v2 = JSON.parse(readFileSync(resolve(EVAL, "params-v2.json"), "utf8")) as Record<string, SearchFilter>;
const store = await load();
const loadedIn = Date.now() - started;
const [{ n: jobCount } = { n: 0 }] = await store.db.query<{ n: number }>(`select count(*)::int as n from jobs`);

const run: Record<string, string[]> = {};
const results: Record<string, SearchResult> = {};
const ms: number[] = [];
for (const t of suite.cases) {
  const params: SearchFilter = mode === "v1" ? { posted_within_days: 30, sort: "relevance", limit: 10, ...t.params } : { posted_within_days: 30, limit: 10, ...v2[t.id] };
  const s = Date.now();
  results[t.id] = await store.search(params);
  ms.push(Date.now() - s);
  run[t.id] = results[t.id]!.jobs.map((j) => j.id);
}

const label = opt("save");
if (label) writeFileSync(resolve(EVAL, "results", `${label}.json`), JSON.stringify(run, null, 1));

// Score this run next to the saved reference runs.
const reference = ["baseline", mode === "v1" ? "rules-v1" : "rules-v2"].filter((r) => r !== label && existsSync(resolve(EVAL, "results", `${r}.json`)));
const runs: Record<string, Record<string, string[]>> = { this: run };
for (const r of reference) runs[r] = JSON.parse(readFileSync(resolve(EVAL, "results", `${r}.json`), "utf8"));
const { maintainer, judges } = verdicts();
const judgedIds = [maintainer, judges].flatMap((v) =>
  Object.entries(v)
    .filter(([c]) => !c.startsWith("_"))
    .flatMap(([, byId]) => Object.keys(byId)),
);
const ids = [...new Set([...Object.values(runs).flatMap((r) => Object.values(r).flat()), ...judgedIds])];
const info = new Map(
  (await store.db.query(`select id, fold_key, title, company from jobs where id = any($1::text[])`, [ids])).map((r) => [String(r.id), r]),
);
const foldOf = (id: string) => String(info.get(id)?.fold_key ?? id);
/** A search's verdicts by opening: a copy of an opening judged in the same search takes its verdict. */
const byOpening = (c: string) => {
  const m = new Map<string, number>();
  for (const v of [judges[c] ?? {}, maintainer[c] ?? {}]) for (const [id, x] of Object.entries(v)) m.set(foldOf(id), x);
  return m;
};
const names = Object.keys(runs);
const totals = Object.fromEntries(names.map((r) => [r, { all: 0, groups: {} as Record<string, number>, repeats: 0, unjudged: 0 }]));
const unjudged: string[] = [];
console.log(`case  ${names.map((r) => r.padStart(9)).join(" ")}  search`);
for (const t of suite.cases) {
  const row = names.map((r) => {
    const seen = new Set<string>();
    let score = 0;
    for (const [rank, id] of (runs[r]![t.id] ?? []).slice(0, 10).entries()) {
      const key = foldOf(id);
      if (seen.has(key)) {
        totals[r]!.repeats++;
        continue;
      }
      seen.add(key);
      const v = maintainer[t.id]?.[id] ?? judges[t.id]?.[id] ?? byOpening(t.id).get(key);
      if (v === undefined) {
        totals[r]!.unjudged++;
        if (r === "this") unjudged.push(`${t.id} #${rank + 1} ${id} | ${info.get(id)?.title} | ${info.get(id)?.company}`);
      }
      score += v ?? 0;
    }
    totals[r]!.all += score;
    totals[r]!.groups[t.group] = (totals[r]!.groups[t.group] ?? 0) + score;
    return score;
  });
  console.log(`${t.id}   ${row.map((s) => String(s).padStart(9)).join(" ")}  ${t.ask}`);
}
const pct = (x: number, of: number) => `${x}/${of} (${Math.round((100 * x) / of)}%)`;
console.log("");
for (const g of [...new Set(suite.cases.map((t) => t.group))]) {
  const of = suite.cases.filter((t) => t.group === g).length * 10;
  console.log(`${g.padEnd(11)} ${names.map((r) => `${r} ${pct(totals[r]!.groups[g] ?? 0, of)}`).join("   ")}`);
}
console.log(`${"all".padEnd(11)} ${names.map((r) => `${r} ${pct(totals[r]!.all, suite.cases.length * 10)}`).join("   ")}`);
console.log(`repeats scored 0: ${names.map((r) => `${r} ${totals[r]!.repeats}`).join(", ")}; results without a verdict: ${names.map((r) => `${r} ${totals[r]!.unjudged}`).join(", ")}`);
const sorted = [...ms].sort((a, b) => a - b);
console.log(
  `params ${mode}; ${jobCount} jobs loaded in ${Math.round(loadedIn / 1000)} s; search median ${sorted[Math.floor(sorted.length / 2)]} ms, slowest ${sorted.at(-1)} ms`,
);
if (unjudged.length) console.log(`\nnot judged yet (score 0 until judged):\n${unjudged.map((u) => `  ${u}`).join("\n")}`);
await store.close();
