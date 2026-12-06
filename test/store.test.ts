import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { terms } from "../src/search.ts";
import { DEFAULT_SETTINGS, readSettings } from "../src/settings.ts";
import { Store } from "../src/store.ts";
import type { Board } from "../src/types.ts";
import { job } from "./helpers.ts";

const board: Board = { ats: "greenhouse", slug: "acme", name: "Acme" };
const T1 = new Date("2026-11-20T00:00:00.000Z");
const T2 = new Date("2026-11-22T00:00:00.000Z");
const clock = (iso: string) => () => new Date(iso);
const ids = (r: { jobs: { id: string }[] }) => r.jobs.map((j) => j.id);

const SEED = [
  job({ id: "greenhouse:acme:1", title: "Backend Engineer (Java)", description: "Spring Boot and Kafka. 2-4 years of experience." }),
  job({ id: "greenhouse:acme:2", title: "Frontend Engineer", location: "Pune", cities: ["Pune"], workplace: "remote", description: "React. 6+ years of experience." }),
  job({ id: "greenhouse:acme:3", title: "Data Scientist", location: "Gurgaon", cities: ["Gurugram"], published_at: null, description: "Python and ML." }),
];

async function seeded() {
  const s = await Store.open(":memory:", { now: clock("2026-11-23T00:00:00Z") });
  await s.syncBoard(board, SEED, 10, T1);
  return s;
}

/** Each stored row's version: Postgres gives a rewritten row a new one. */
const versions = async (s: Store, table = "jobs") =>
  (await s.db.query<{ x: string }>(`select xmin::text as x from ${table} order by 1`)).map((r) => r.x).join(",");

test("terms: words and quoted phrases; OR, AND and NOT are dropped", () => {
  assert.deepEqual(terms('java OR kotlin "spring boot"'), ["java", "kotlin", "spring boot"]);
  assert.deepEqual(terms('"'), []);
  assert.deepEqual(terms(undefined), []);
});

test("search by text, city (old names too), remote and experience", async () => {
  const s = await seeded();
  assert.equal((await s.search({})).total, 3);
  assert.deepEqual(ids(await s.search({ query: "kafka" })), ["greenhouse:acme:1"]);
  assert.equal((await s.search({ query: "java OR react", sort: "relevance" })).total, 2, "every word counts; not every word must appear");
  assert.deepEqual(ids(await s.search({ city: "Gurgaon" })), ["greenhouse:acme:3"]);
  assert.deepEqual(ids(await s.search({ city: "bangalore" })), ["greenhouse:acme:1"]);
  assert.deepEqual(ids(await s.search({ city: ["Gurgaon", "bangalore"] })).sort(), ["greenhouse:acme:1", "greenhouse:acme:3"], "several cities: a job in any of them");
  assert.deepEqual(ids(await s.search({ city: ["Pune", "Nowhere-pur"] })), ["greenhouse:acme:2"], "an unknown name beside a known one");
  assert.equal((await s.search({ city: [] as string[] })).total, 3, "no city: all of India");
  assert.deepEqual(ids(await s.search({ remote: true })), ["greenhouse:acme:2"]);
  // A job that states no experience and no level is kept; one asking 6+ years is not.
  assert.deepEqual(ids(await s.search({ max_experience_years: 3 })).sort(), ["greenhouse:acme:1", "greenhouse:acme:3"]);
  const one = (await s.search({ query: "kafka" })).jobs[0]!;
  assert.equal(one.experience, "2–4 years");
  assert.deepEqual(one.cities, ["Bengaluru"]);
  assert.match(one.snippet, /^Spring Boot/);
  await s.close();
});

test("each result is a strong or partial match, with why; strong ones first", async () => {
  const s = await seeded();
  await s.syncBoard({ ats: "lever", slug: "beta", name: "Beta" }, [job({ id: "lever:beta:1", title: "Full Stack Developer", description: "Node and React. 1-2 years of experience." })], 1, T1);
  const r = await s.search({ role: "backend", max_experience_years: 3 });
  assert.deepEqual(ids(r), ["greenhouse:acme:1", "lever:beta:1"]);
  assert.deepEqual(
    r.jobs.map((j) => j.match),
    ["strong", "partial"],
  );
  assert.deepEqual(r.jobs[0]!.why, ["role: backend", "experience 2–4 years"]);
  assert.match(r.jobs[1]!.why[0]!, /^near role: full-stack/);
  assert.equal(r.strong, 1);
  const skills = await s.search({ skills: ["Spring", "kafka", "Haskell"] });
  assert.deepEqual(ids(skills), ["greenhouse:acme:1"]);
  assert.deepEqual(skills.notes, ["not on the skills list, so looked for as words in the posting: haskell"]);
  const unknown = await s.search({ skills: ["haskell", "pandas", "Spark"] });
  assert.equal(unknown.total, 0, "an unknown skill widens the filter, it does not match every job");
  const asWords = await s.search({ skills: ["kafka", "Spring Boot", "Machine Learning", "Python", "banking"] });
  assert.deepEqual(ids(asWords).sort(), ["greenhouse:acme:1", "greenhouse:acme:3"]);
  await s.close();
});

test("a refresh writes only jobs that changed; an open job's last sighting is its board's last read", async () => {
  const s = await seeded();
  const before = await versions(s);
  const T3 = new Date("2026-11-23T00:00:00.000Z");
  assert.deepEqual(await s.syncBoard(board, SEED, 10, T2), { added: 0, reopened: 0, closed: 0, open: 3, held: 0, written: 0 });
  assert.equal(await versions(s), before, "no row rewritten");
  assert.equal((await s.job("greenhouse:acme:1"))!.last_seen, T2.toISOString(), "seen at the read, though not written");
  assert.equal((await s.job("greenhouse:acme:1"))!.first_seen, T1.toISOString());

  // One posting edited by its employer: that job alone is written.
  const edited = SEED.map((j) => (j.id === "greenhouse:acme:2" ? { ...j, description: "React and TypeScript. 6+ years of experience." } : j));
  assert.equal((await s.syncBoard(board, edited, 10, T3)).written, 1);
  assert.match((await s.job("greenhouse:acme:2"))!.text, /TypeScript/);

  // A new rules version re-reads every job (simulated: the stored fingerprints no longer match).
  await s.db.query(`update jobs set fingerprint = 'rules v0'`);
  assert.equal((await s.syncBoard(board, edited, 10, T3)).written, 3);
  await s.close();
});

test("company text that appears or changes re-reads the jobs it touches, and is itself rewritten only then", async () => {
  const s = await Store.open(":memory:", { now: clock("2026-11-23T00:00:00Z") });
  const about = "About Acme: we build payment systems for banks and merchants across the whole of Asia.";
  const a = job({ id: "greenhouse:acme:1", title: "Account Executive", description: `${about}\nSell to banks.` });
  const b = job({ id: "greenhouse:acme:2", title: "Backend Engineer", description: `${about}\nBuild payment APIs.` });
  await s.syncBoard(board, [a], 1, T1);
  assert.match((await s.job(a.id))!.text, /About Acme/, "one posting: nothing repeats, so all of it is the job's own");
  assert.equal((await s.syncBoard(board, [a, b], 2, T2)).written, 2, "the repeat makes it company text: the first job is read again");
  assert.equal((await s.job(a.id))!.text, "Sell to banks.");
  const text = await versions(s, "company_text");
  assert.equal((await s.syncBoard(board, [a, b], 2, new Date("2026-11-23T00:00:00Z"))).written, 0);
  assert.equal(await versions(s, "company_text"), text, "unchanged company text is not rewritten");
  await s.close();
});

test("a refresh closes jobs no longer listed, reopens returning ones, and keeps saved descriptions", async () => {
  const s = await seeded();
  const r = await s.syncBoard(board, [job({ id: "greenhouse:acme:1", description: "" }), job({ id: "greenhouse:acme:4", title: "SRE" })], 10, T2);
  assert.deepEqual(r, { added: 1, reopened: 0, closed: 2, open: 2, held: 0, written: 2 });
  assert.equal((await s.job("greenhouse:acme:2"))?.closed_at, T2.toISOString());
  assert.match((await s.job("greenhouse:acme:1"))!.text, /Kafka/, "an empty description does not overwrite a saved one");
  assert.equal((await s.job("greenhouse:acme:1"))!.first_seen, T1.toISOString());
  assert.equal((await s.job("GREENHOUSE:ACME:1"))?.id, "greenhouse:acme:1", "ids match case-insensitively");

  const since = await s.since(T2.toISOString(), {});
  assert.deepEqual(ids(since.new), ["greenhouse:acme:4"]);
  assert.equal(since.closed.count, 2);

  const back = await s.syncBoard(board, [job({ id: "greenhouse:acme:2" })], 10, new Date("2026-11-23T00:00:00.000Z"));
  assert.equal(back.reopened, 1);
  assert.equal((await s.job("greenhouse:acme:2"))?.closed_at, null);
  await s.close();
});

test("a job listed twice by its board is written once, with both places", async () => {
  const s = await seeded();
  const r = await s.syncBoard(board, [job({ id: "greenhouse:acme:7" }), job({ id: "greenhouse:acme:7", location: "Pune", cities: ["Pune"], description: "" })], 10, T2);
  assert.equal(r.open, 1);
  const v = (await s.job("greenhouse:acme:7"))!;
  assert.deepEqual(v.cities, ["Bengaluru", "Pune"]);
  assert.equal(v.location, "Bengaluru, India; Pune");
  assert.match(v.text, /Java services/, "the description of the copy that has one");
  await s.close();
});

test("a board that suddenly lists nothing keeps its jobs until a second read agrees", async () => {
  const s = await seeded();
  assert.deepEqual(await s.syncBoard(board, [], 10, T2), { added: 0, reopened: 0, closed: 0, open: 3, held: 3, written: 0 }, "one empty read could be a glitch");
  assert.equal((await s.status()).open_jobs, 3);
  // A normal read in between starts the count again.
  await s.syncBoard(board, [job({ id: "greenhouse:acme:1" })], 10, T2);
  assert.equal((await s.syncBoard(board, [], 10, T2)).held, 1);
  const agreed = await s.syncBoard(board, [], 10, new Date("2026-11-23T00:00:00Z"));
  assert.deepEqual(agreed, { added: 0, reopened: 0, closed: 1, open: 0, held: 0, written: 0 }, "two empty reads in a row close the jobs");
  assert.equal((await s.status()).open_jobs, 0);
  await s.close();
});

test("only the first 12 words or phrases of a query count", async () => {
  const s = await seeded();
  const r = await s.search({ query: "a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 kafka" });
  assert.equal(r.total, 0, "the 13th word is ignored");
  assert.match(r.notes![0]!, /only the first 12 .* ignored: kafka/);
  await s.close();
});

test("only jobs posted in the window the index keeps (KEEP_DAYS) are kept", async () => {
  const s = await seeded();
  const r = await s.syncBoard(board, [job({ id: "greenhouse:acme:1" }), job({ id: "greenhouse:acme:9", published_at: "2026-08-01T00:00:00.000Z" })], 10, T2);
  assert.equal(r.open, 1, "an old job still listed is not written");
  assert.equal(await s.job("greenhouse:acme:9"), null);
  // Months later, everything has aged out, closed or not.
  assert.equal(await s.prune(new Date("2027-03-01T00:00:00Z")), 3);
  assert.equal((await s.status()).open_jobs, 0);
  await s.close();
});

test("company boilerplate is kept apart from the job's own text and is not searched", async () => {
  const s = await Store.open(":memory:", { now: clock("2026-11-23T00:00:00Z") });
  const about = "About Acme: we are a leading provider of Java and cloud solutions across the world.";
  const reqs = "Must have 3+ years of Go and strong distributed systems skills in production.";
  await s.syncBoard(
    board,
    [
      job({ id: "greenhouse:acme:1", title: "Account Executive", description: `${about}\nSell our product to banks.` }),
      job({ id: "greenhouse:acme:2", title: "Backend Engineer", description: `${about}\nRequirements\n${reqs}` }),
      job({ id: "greenhouse:acme:3", title: "Platform Engineer", description: `${about}\nRequirements\n${reqs}` }),
    ],
    3,
    T1,
  );
  const v = (await s.job("greenhouse:acme:2"))!;
  assert.equal(v.company_text, about);
  assert.equal(v.text, `Requirements\n${reqs}`, "requirements a company repeats are still the job's own");
  assert.equal(v.experience, "3+ years");
  assert.deepEqual(v.skills.required, ["go"]);
  assert.deepEqual(ids(await s.search({ query: "java" })), [], "Java only in the company's blurb matches nothing");
  assert.equal((await s.search({ query: "banks" })).jobs[0]?.snippet, "Sell our product to banks.");
  await s.close();
});

test("repeats of one opening fold into one result with all its cities; thin city searches count other cities", async () => {
  const s = await Store.open(":memory:", { now: clock("2026-11-23T00:00:00Z") });
  const pune = { location: "Pune", cities: ["Pune"] };
  await s.syncBoard(
    board,
    [
      job({ id: "greenhouse:acme:1", title: "Sr. Backend Engineer (R123456) - Pune", ...pune }),
      job({ id: "greenhouse:acme:2", title: "Senior Backend Engineer - Bengaluru" }),
      job({ id: "greenhouse:acme:3", title: "Backend Developer", published_at: "2026-11-21T00:00:00.000Z" }),
      job({ id: "greenhouse:acme:4", title: "Recruiter", ...pune, description: "Hire engineers." }),
    ],
    4,
    T1,
  );
  const r = await s.search({ role: "backend" });
  assert.equal(r.total, 3);
  assert.equal(r.openings, 2);
  const senior = r.jobs.find((j) => j.openings === 2)!;
  assert.deepEqual([...senior.cities].sort(), ["Bengaluru", "Pune"]);
  const inPune = await s.search({ role: "backend", city: "Pune" });
  assert.equal(inPune.strong, 1);
  assert.deepEqual(inPune.similar_in_other_cities, [{ city: "Bengaluru", openings: 2 }]);
  const inPuneOrBengaluru = await s.search({ role: "backend", city: ["Pune", "Bangalore"] });
  assert.equal(inPuneOrBengaluru.openings, 2);
  assert.deepEqual(inPuneOrBengaluru.similar_in_other_cities, [], "the cities asked are not counted as elsewhere");
  await s.close();
});

test("opened without migrating (the public server's read-only login): no schema statements, the version still checked", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pglite-"));
  const empty = mkdtempSync(join(tmpdir(), "pglite-"));
  try {
    await assert.rejects(Store.open(empty, { migrate: false }), /no schema yet: run `npm run refresh`/);
    const owner = await Store.open(dir, { now: clock("2026-11-23T00:00:00Z") });
    await owner.syncBoard(board, SEED, 10, T1);
    assert.deepEqual(await readSettings(owner.db), DEFAULT_SETTINGS, "the settings table, with its default rows");
    await owner.db.query(`drop index jobs_first_seen`);
    await owner.close();

    const reader = await Store.open(dir, { migrate: false, poolMax: 1, now: clock("2026-11-23T00:00:00Z") });
    assert.equal((await reader.search({ query: "kafka" })).total, 1);
    const [i] = await reader.db.query(`select to_regclass('public.jobs_first_seen') as i`);
    assert.equal(i?.i, null, "a missing index stays missing: nothing was migrated");
    await reader.db.query(`update schema_info set version = 99`);
    await reader.close();
    await assert.rejects(Store.open(dir, { migrate: false }), /schema version 99, this code needs 1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(empty, { recursive: true, force: true });
  }
});

test("companies and status", async () => {
  const s = await seeded();
  await s.syncBoard({ ats: "lever", slug: "empty", name: "Empty Co" }, [], 4, T1);
  assert.deepEqual(
    (await s.companies()).companies.map((c) => [c.name, c.open_jobs]),
    [["Acme", 3]],
  );
  assert.equal((await s.companies({ min_open_jobs: 0 })).total, 2);
  assert.equal((await s.companies({ city: "Pune" })).companies[0]?.open_jobs, 1);
  assert.equal((await s.companies({ city: ["Pune", "Gurgaon"] })).companies[0]?.open_jobs, 2);
  const st = await s.status();
  assert.equal(st.open_jobs, 3);
  assert.equal(st.companies, 2);
  assert.equal(st.companies_hiring, 1);
  assert.equal(st.remote_jobs, 1);
  assert.deepEqual(await s.cityCounts(), [
    { city: "Bengaluru", open_jobs: 1 },
    { city: "Gurugram", open_jobs: 1 },
    { city: "Pune", open_jobs: 1 },
  ]);
  await s.close();
});

test("words all asked for in a job's skills or requirements are a strong match, whatever its title", async () => {
  const s = await Store.open(":memory:", { now: clock("2026-11-23T00:00:00Z") });
  await s.syncBoard(
    board,
    [
      job({ id: "greenhouse:acme:1", title: "Software Engineer", description: "Build our agents.\n\nRequirements\n- Python\n- LangChain\n- FastAPI\n- 2-4 years of experience" }),
      job({ id: "greenhouse:acme:2", title: "Payroll Analyst", description: "Run payroll. Our tools team uses Python, LangChain and FastAPI.\n\nRequirements\n- Excel" }),
    ],
    2,
    T1,
  );
  const r = await s.search({ query: "python langchain fastapi" });
  assert.deepEqual(ids(r), ["greenhouse:acme:1", "greenhouse:acme:2"]);
  assert.deepEqual(r.jobs.map((j) => j.match), ["strong", "partial"], "words only mentioned elsewhere stay partial");
  assert.match(r.jobs[0]!.why[0]!, /3 of 3, 0 in title, 3 asked for/);
  await s.close();
});

test("min_experience_years: jobs below the floor are partial, after the close ones; up to N years alone keeps them strong", async () => {
  const s = await Store.open(":memory:", { now: clock("2026-11-23T00:00:00Z") });
  await s.syncBoard(
    board,
    [
      job({ id: "greenhouse:acme:1", title: "Associate Java Developer", description: "Java. 0-1 years of experience.", published_at: "2026-11-21T00:00:00.000Z" }),
      job({ id: "greenhouse:acme:2", title: "Java Developer", description: "Java. 2-4 years of experience." }),
    ],
    2,
    T1,
  );
  const upTo = await s.search({ query: "java", max_experience_years: 3 });
  assert.deepEqual(upTo.jobs.map((j) => j.match), ["strong", "strong"]);
  const floor = await s.search({ query: "java", max_experience_years: 3, min_experience_years: 2 });
  assert.deepEqual(ids(floor), ["greenhouse:acme:2", "greenhouse:acme:1"]);
  assert.deepEqual(floor.jobs.map((j) => j.match), ["strong", "partial"]);
  assert.ok(floor.jobs[1]!.why.some((w) => /^below 2 years: entry 0–1 years/.test(w)), floor.jobs[1]!.why.join(" | "));
  await s.close();
});

const WALK_INS = [
  job({ id: "greenhouse:acme:1", title: "Walk-in Drive - Process Associate - 30th November", published_at: "2026-11-20T00:00:00.000Z" }),
  job({ id: "greenhouse:acme:2", title: "Customer Support", description: "Walk-in interview on 2nd December 2026. Venue: Pune office.", published_at: "2026-11-21T00:00:00.000Z" }),
  job({ id: "greenhouse:acme:3", title: "Backend Engineer" }),
];

test("walk-in drives: labelled with their days; the filter keeps drives still ahead; a passed one says so", async () => {
  const s = await Store.open(":memory:", { now: clock("2026-12-01T06:00:00Z") });
  await s.syncBoard(board, WALK_INS, 3, T1);
  const all = await s.search({});
  const byId = new Map(all.jobs.map((j) => [j.id, j.walk_in]));
  assert.deepEqual(byId.get("greenhouse:acme:1"), { dates: ["2026-11-30"], passed: true }, "30 November is behind us on 1 December");
  assert.deepEqual(byId.get("greenhouse:acme:2"), { dates: ["2026-12-02"], passed: false });
  assert.equal(byId.get("greenhouse:acme:3"), null);
  assert.deepEqual(ids(await s.search({ walk_in: true })), ["greenhouse:acme:2"]);
  assert.deepEqual(ids(await s.search({ walk_in: false })), ["greenhouse:acme:3"]);
  assert.deepEqual((await s.job("greenhouse:acme:2"))!.walk_in, { dates: ["2026-12-02"], passed: false }, "get_job says so too");
  await s.close();
});

test("a public server opened before a refresh adds the walk-in columns reads them as absent, without failing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pglite-"));
  try {
    const owner = await Store.open(dir, { now: clock("2026-12-01T06:00:00Z") });
    await owner.syncBoard(board, WALK_INS, 3, T1);
    await owner.db.query(`alter table jobs drop column walk_in, drop column walk_in_dates`);
    await owner.close();
    const reader = await Store.open(dir, { migrate: false, now: clock("2026-12-01T06:00:00Z") });
    assert.equal(reader.walkIn, false);
    const r = await reader.search({});
    assert.equal(r.total, 3);
    assert.ok(r.jobs.every((j) => j.walk_in === null));
    assert.equal((await reader.search({ walk_in: true })).total, 0);
    assert.equal((await reader.since("2026-01-01T00:00:00Z", {})).new.count, 3);
    await reader.close();
    const migrated = await Store.open(dir, { now: clock("2026-12-01T06:00:00Z") });
    assert.equal(migrated.walkIn, true, "the next refresh adds them");
    await migrated.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("strong_only: close matches alone, by role and by words, the count too", async () => {
  const s = await seeded();
  await s.syncBoard({ ats: "lever", slug: "beta", name: "Beta" }, [job({ id: "lever:beta:1", title: "Full Stack Developer", description: "Node and React. 1-2 years of experience." })], 1, T1);
  const all = await s.search({ role: "backend", sort: "newest" });
  assert.ok(all.jobs.some((j) => j.match === "partial"));
  const close = await s.search({ role: "backend", sort: "newest", strong_only: true });
  assert.deepEqual(ids(close), ["greenhouse:acme:1"]);
  assert.equal(close.total, 1);
  const words = await s.search({ query: "java kafka", strong_only: true });
  assert.deepEqual([ids(words), words.total], [["greenhouse:acme:1"], 1]);
  await s.close();
});
