import assert from "node:assert/strict";
import { test } from "node:test";
import { discover, probe } from "../src/discover.ts";
import { INDEX_VERSION, MemoryKv, REFRESH_LOCK } from "../src/kv.ts";
import { refresh } from "../src/refresh.ts";
import { Store } from "../src/store.ts";
import { FakeHttp } from "./helpers.ts";
import * as F from "./fixtures.ts";

test("refresh: boards read into the index; a failing board keeps its jobs", async () => {
  const store = await Store.open(":memory:", { now: () => new Date("2026-11-23T00:00:00Z") });
  const routes: Record<string, unknown> = {
    [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard,
    [`${F.LEVER}/acme?mode=json`]: F.leverBoard,
    [`${F.SR}/acme/postings?limit=1`]: { totalFound: 2 },
    [`${F.SR}/acme/postings?country=in&limit=100&offset=0`]: { totalFound: 1, content: [F.srPosting("2000")] },
    [`${F.SR}/acme/postings/2000`]: F.srDetail("2000"),
  };
  const http = new FakeHttp(routes);
  const boards = [
    { ats: "greenhouse" as const, slug: "acme", name: "Acme" },
    { ats: "lever" as const, slug: "acme", name: "Acme Lever" },
    { ats: "smartrecruiters" as const, slug: "acme", name: "Acme" },
  ];
  const first = await refresh(store, boards, http);
  assert.equal(first.read, 3);
  assert.equal(first.open_jobs, 3);
  assert.equal(first.descriptions_fetched, 1);
  assert.equal((await store.job(`lever:acme:${F.LEVER_ID}`))?.company, "Acme Lever", "Lever names no employer: the board's name is used");
  assert.match((await store.job("smartrecruiters:acme:2000"))!.text, /Spring Boot/);
  assert.equal((await store.job("smartrecruiters:acme:2000"))!.company, "Acme", "the list's name, also on jobs read afresh for their description");
  assert.equal((await store.job("greenhouse:acme:101"))!.company, "Acme", "the list's name over the board's own (Acme India)");

  // Lever goes down: its job must not be closed. SmartRecruiters' description is not fetched twice.
  routes[`${F.LEVER}/acme?mode=json`] = [500, "oops"];
  http.calls = [];
  const second = await refresh(store, boards, http);
  assert.equal(second.failed.length, 1);
  assert.match(second.failed[0]!.error, /HTTP 500/);
  assert.equal(second.closed, 0);
  assert.equal(second.written, 0, "the boards read again list the same jobs: nothing is rewritten");
  assert.equal((await store.job(`lever:acme:${F.LEVER_ID}`))?.closed_at, null);
  assert.equal(second.descriptions_fetched, 0);
  assert.ok(!http.calls.includes(`${F.SR}/acme/postings/2000`));
  const sr = (await store.job("smartrecruiters:acme:2000"))!;
  assert.equal(sr.experience_min, 2, "what was read with the description survives a refresh that does not re-read it");
  assert.equal(sr.url, "https://jobs.smartrecruiters.com/Acme/2000-java-developer");
  assert.equal(((await store.lastRun("refresh"))!.stats as { failed: unknown[] }).failed.length, 1);

  // Greenhouse's board is deleted (404): not a failure but an empty read, held once, then closed.
  delete routes[`${F.GH}/acme/jobs?content=true`];
  const third = await refresh(store, boards, http);
  assert.deepEqual(third.gone, ["greenhouse/acme"]);
  assert.equal(third.failed.length, 1, "only Lever, still down");
  assert.equal((await store.job("greenhouse:acme:101"))?.closed_at, null, "held: one read is not trusted");
  const fourth = await refresh(store, boards, http);
  assert.equal(fourth.closed, 1);
  assert.notEqual((await store.job("greenhouse:acme:101"))?.closed_at, null, "closed once a second read agrees");
  assert.match((await store.companies({ query: "acme", min_open_jobs: 0 })).companies.find((c) => c.ats === "greenhouse")?.error ?? "", /board not found/);
  await store.close();
});

test("refresh: jobs older than the window are neither fetched nor written", async () => {
  const store = await Store.open(":memory:", { now: () => new Date("2026-12-10T00:00:00Z") });
  const old = { ...F.srPosting("2001"), releasedDate: "2026-09-01T00:00:00.000Z" };
  const http = new FakeHttp({
    [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard,
    [`${F.SR}/acme/postings?limit=1`]: { totalFound: 2 },
    [`${F.SR}/acme/postings?country=in&limit=100&offset=0`]: { totalFound: 2, content: [F.srPosting("2000"), old] },
    [`${F.SR}/acme/postings/2000`]: F.srDetail("2000"),
    [`${F.SR}/acme/postings/2001`]: F.srDetail("2001"),
  });
  const r = await refresh(store, [{ ats: "greenhouse", slug: "acme", name: "Acme" }, { ats: "smartrecruiters", slug: "acme", name: "Acme" }], http);
  assert.equal(r.open_jobs, 2);
  assert.equal(r.descriptions_fetched, 1);
  assert.ok(!http.calls.includes(`${F.SR}/acme/postings/2001`));
  assert.equal(await store.job("smartrecruiters:acme:2001"), null);
  await store.close();
});

test("refresh: the Redis lock keeps two from overlapping; a finished one bumps the index version", async () => {
  const store = await Store.open(":memory:", { now: () => new Date("2026-11-23T00:00:00Z") });
  const http = new FakeHttp({ [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard });
  const boards = [{ ats: "greenhouse" as const, slug: "acme", name: "Acme" }];
  const kv = new MemoryKv();
  await kv.set(REFRESH_LOCK, "2026-11-22T23:00:00.000Z another-run", { ex: 3600, nx: true });
  const skipped = await refresh(store, boards, http, { kv });
  assert.match(skipped.note!, /another refresh holds lock:refresh \(since 2026-11-22T23:00:00.000Z\)/);
  assert.equal(skipped.read, 0);
  assert.deepEqual(http.calls, [], "nothing read");
  assert.equal(await store.lastRun("refresh"), null, "and no run recorded");
  assert.equal(await kv.get(INDEX_VERSION), null);
  assert.equal(await kv.get(REFRESH_LOCK), "2026-11-22T23:00:00.000Z another-run", "another's lock is left alone");

  await kv.del(REFRESH_LOCK);
  const done = await refresh(store, boards, http, { kv });
  assert.equal(done.note, undefined);
  assert.equal(done.read, 1);
  assert.equal(await kv.get(INDEX_VERSION), (await store.lastRun("refresh"))!.finished_at, "the version is the run's finish time");
  assert.equal(await kv.get(REFRESH_LOCK), null, "the lock is let go");

  // A refresh that fails lets the lock go too, and leaves the version as it was.
  const version = await kv.get(INDEX_VERSION);
  store.prune = async () => Promise.reject(new Error("disk full"));
  await assert.rejects(refresh(store, boards, http, { kv }), /disk full/);
  assert.equal(await kv.get(REFRESH_LOCK), null);
  assert.equal(await kv.get(INDEX_VERSION), version);
  await store.close();
});

test("discovery: names tried on every ATS; boards without India jobs stay out", async () => {
  const http = new FakeHttp({
    [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard,
    "https://acme.recruitee.com/api/offers/": F.recruiteeOffers,
    [`${F.SR}/acme/postings?limit=1`]: { totalFound: 0 },
    [`${F.SR}/acme/postings?country=in&limit=100&offset=0`]: { totalFound: 0, content: [] },
    [`${F.LEVER}/faraway?mode=json`]: [F.leverBoard[1]],
  });
  const found = await probe("Acme", http);
  assert.deepEqual(found.map((f) => [f.ats, f.slug, f.india_jobs]).sort(), [
    ["greenhouse", "acme", 1],
    ["recruitee", "acme", 1],
  ]);
  const now = Date.parse("2026-11-23T00:00:00Z");
  const r = await discover({ names: ["Acme", "acme "], boards: { lever: ["faraway"] } }, [], http, { now });
  assert.equal(r.added, 2);
  assert.deepEqual(r.no_india, ["lever/faraway (Faraway, 1 jobs)"]);
  assert.deepEqual(r.companies.map((c) => `${c.ats}/${c.slug}=${c.name}`).sort(), ["greenhouse/acme=Acme India", "recruitee/acme=Acme BV"]);

  // An excluded board stays out, and is taken out of an existing list.
  const ex = await discover({ names: ["Acme"], boards: {}, exclude: { "recruitee/acme": "aggregator" } }, [{ ats: "recruitee", slug: "acme", name: "Acme BV" }], http, { now });
  assert.deepEqual(ex.companies.map((c) => c.ats), ["greenhouse"]);
  assert.deepEqual(ex.dropped, ["recruitee/acme: aggregator"]);
});

test("discovery: abandoned boards with only old or test postings stay out; recheck drops them", async () => {
  const old = { ...F.greenhouseBoard.jobs[0]!, id: 201, title: "Backend Developer", first_published: "2019-03-01T00:00:00Z" };
  const test = { ...F.greenhouseBoard.jobs[0]!, id: 202, title: "test" };
  const http = new FakeHttp({
    [`${F.GH}/stale/jobs?content=true`]: { jobs: [old] },
    [`${F.GH}/testonly/jobs?content=true`]: { jobs: [test] },
    [`${F.GH}/careers/jobs?content=true`]: { jobs: [{ ...F.greenhouseBoard.jobs[0]!, company_name: "Careers at KKR" }] },
  });
  const now = Date.parse("2026-11-23T00:00:00Z");
  const r = await discover({ names: [], boards: { greenhouse: ["stale", "testonly", "careers"] } }, [], http, { now });
  assert.deepEqual(r.companies.map((c) => `${c.slug}=${c.name}`), ["careers=KKR"]);
  assert.deepEqual(r.stale, ["greenhouse/stale (Acme India, newest India job 2019-03-01)"]);
  assert.deepEqual(r.no_india, ["greenhouse/testonly (Acme India, 1 jobs)"]);

  const existing = [
    { ats: "greenhouse" as const, slug: "stale", name: "Stale Co" },
    { ats: "greenhouse" as const, slug: "careers", name: "Careers at KKR" },
    { ats: "greenhouse" as const, slug: "down", name: "Down Co" },
  ];
  const re = await discover({ names: ["ignored in a recheck"], boards: {} }, existing, http, { now, recheck: true });
  assert.deepEqual(re.companies.map((c) => `${c.slug}=${c.name}`).sort(), ["careers=KKR", "down=Down Co"], "a board that cannot be read is kept");
  assert.deepEqual(re.dropped, ["greenhouse/stale: newest India job published 2019-03-01"]);
  assert.ok(!http.calls.some((u) => u.includes("ignored")), "a recheck tries no names");
});

test("refresh: a start within the gap of the last start does nothing; a later one runs", async () => {
  let now = new Date("2026-12-06T02:30:00Z");
  const store = await Store.open(":memory:", { now: () => now });
  const http = new FakeHttp({ [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard });
  const boards = [{ ats: "greenhouse" as const, slug: "acme", name: "Acme" }];
  assert.equal((await refresh(store, boards, http, { minGapMinutes: 60 })).read, 1, "no refresh yet: it runs");
  now = new Date("2026-12-06T03:10:00Z");
  http.calls = [];
  const skipped = await refresh(store, boards, http, { minGapMinutes: 60 });
  assert.match(skipped.note!, /the last refresh started 40 minutes ago \(under 60\): nothing read/);
  assert.deepEqual(http.calls, []);
  now = new Date("2026-12-06T04:30:00Z");
  assert.equal((await refresh(store, boards, http, { minGapMinutes: 60 })).read, 1, "two hours on, it runs");
  assert.equal((await refresh(store, boards, http)).read, 1, "with no gap (--force), always");
  await store.close();
});

test("refresh: a system read once a day (SuccessFactors) is left as it is until a day has passed", async () => {
  let now = new Date("2026-12-06T02:30:00Z");
  const store = await Store.open(":memory:", { now: () => now });
  const feed = "https://careers.acme.com/sitemal.xml";
  const http = new FakeHttp({ [feed]: F.sfFeed, [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard });
  const boards = [
    { ats: "successfactors" as const, slug: "careers.acme.com", name: "Acme" },
    { ats: "greenhouse" as const, slug: "acme", name: "Acme" },
  ];
  const first = await refresh(store, boards, http);
  assert.equal(first.read, 2);
  assert.equal(first.not_due, 0);
  const sfOpen = (await store.companies({ ats: "successfactors" })).companies[0]!.open_jobs;
  assert.ok(sfOpen > 0);

  now = new Date("2026-12-06T04:30:00Z");
  http.calls = [];
  const second = await refresh(store, boards, http);
  assert.deepEqual([second.read, second.not_due], [1, 1], "two hours on: Greenhouse read, SuccessFactors not due");
  assert.ok(!http.calls.includes(feed));
  assert.equal((await store.companies({ ats: "successfactors" })).companies[0]!.open_jobs, sfOpen, "its jobs stay as they were");

  now = new Date("2026-12-07T02:10:00Z");
  http.calls = [];
  const third = await refresh(store, boards, http);
  assert.equal(third.not_due, 0, "a day on (less the half hour of slack), it is read again");
  assert.ok(http.calls.includes(feed));
  await store.close();
});

test("refresh: over the database limit, boards keep and close the jobs they hold, but no new job is written", async () => {
  const store = await Store.open(":memory:", { now: () => new Date("2026-11-23T00:00:00Z") });
  const routes: Record<string, unknown> = { [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard, [`${F.LEVER}/acme?mode=json`]: F.leverBoard };
  const http = new FakeHttp(routes);
  const gh = { ats: "greenhouse" as const, slug: "acme", name: "Acme" };
  const lever = { ats: "lever" as const, slug: "acme", name: "Acme Lever" };
  const first = await refresh(store, [gh], http, { databaseMB: async () => 200 });
  assert.equal(first.database_mb, 200);
  assert.equal(first.open_jobs, 1);

  const full = await refresh(store, [gh, lever], http, { databaseMB: async () => 460 });
  assert.equal(full.new_jobs_held_for_space, 1, "the new board's job is held back");
  assert.equal(await store.job(`lever:acme:${F.LEVER_ID}`), null);
  assert.equal((await store.job("greenhouse:acme:101"))?.closed_at, null, "the stored job stays open and up to date");
  await store.close();
});

/** Counts the characters of job text the database sends back: what a database on another host (Supabase) bills as egress. */
function textRead(store: Store) {
  const seen = { chars: 0 };
  const count = (rows: unknown[]) => {
    for (const r of rows as Record<string, unknown>[]) for (const k of ["description", "own_text", "requirements", "preview"]) seen.chars += String(r[k] ?? "").length;
  };
  const db = store.db as { query: Store["db"]["query"]; tx: Store["db"]["tx"] };
  const query = db.query.bind(db);
  const tx = db.tx.bind(db);
  db.query = (async (sql: string, params?: unknown[]) => {
    const rows = await query(sql, params);
    count(rows);
    return rows;
  }) as typeof db.query;
  db.tx = (fn) =>
    tx((inner) =>
      fn({
        ...inner,
        query: (async (sql: string, params?: unknown[]) => {
          const rows = await inner.query(sql, params);
          count(rows);
          return rows;
        }) as typeof inner.query,
      }),
    );
  return seen;
}

test("refresh: boards listed with their descriptions are synced without reading any job text back out of the database", async () => {
  let now = new Date("2026-11-23T00:00:00Z");
  const store = await Store.open(":memory:", { now: () => now });
  const http = new FakeHttp({ [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard, [`${F.LEVER}/acme?mode=json`]: F.leverBoard });
  const boards = [
    { ats: "greenhouse" as const, slug: "acme", name: "Acme" },
    { ats: "lever" as const, slug: "acme", name: "Acme Lever" },
  ];
  assert.equal((await refresh(store, boards, http)).added, 2);
  const read = textRead(store);
  now = new Date("2026-11-23T02:00:00Z");
  const second = await refresh(store, boards, http);
  assert.deepEqual([second.read, second.written, second.closed], [2, 0, 0], "nothing changed: nothing written, nothing closed");
  assert.equal(read.chars, 0, "and no description was read back to find that out");
  await store.close();
});

test("refresh: a board not due is not read back out of the database either, and a changed job is still written", async () => {
  let now = new Date("2026-12-06T02:30:00Z");
  const store = await Store.open(":memory:", { now: () => now });
  const feed = "https://careers.acme.com/sitemal.xml";
  const routes: Record<string, unknown> = { [feed]: F.sfFeed, [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard };
  const http = new FakeHttp(routes);
  const boards = [
    { ats: "successfactors" as const, slug: "careers.acme.com", name: "Acme" },
    { ats: "greenhouse" as const, slug: "acme", name: "Acme" },
  ];
  await refresh(store, boards, http);
  const read = textRead(store);
  now = new Date("2026-12-06T04:30:00Z");
  const second = await refresh(store, boards, http);
  assert.equal(second.not_due, 1);
  assert.equal(read.chars, 0, "SuccessFactors' stored text stays in the database while it is not due");

  // A job whose posting changes is rewritten, with the others of its board left alone.
  const changed = structuredClone(F.greenhouseBoard) as { jobs: { content: string }[] };
  changed.jobs[0]!.content += " <p>Now also hiring for Rust.</p>";
  routes[`${F.GH}/acme/jobs?content=true`] = changed;
  now = new Date("2026-12-06T06:30:00Z");
  const third = await refresh(store, boards, http);
  assert.equal(third.written, 1);
  await store.close();
});
