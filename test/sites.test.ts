import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { ADAPTERS, parseJobId } from "../src/ats/index.ts";
import { siteJobId } from "../src/ats/site.ts";
import type { HttpInit } from "../src/http.ts";
import { INDEX_VERSION, MemoryKv, SITES_LOCK } from "../src/kv.ts";
import { jobPostings, readJobPage } from "../src/sites/jsonld.ts";
import { checkSite, refreshSites, type SiteEntry, type SitesOptions } from "../src/sites/refresh.ts";
import { parseRobots, parseSitemap, readSitemap, robotsAllow } from "../src/sites/sitemap.ts";
import { Store } from "../src/store.ts";
import { Answer, FakeHttp } from "./helpers.ts";
import * as F from "./sites-fixtures.ts";

const ref = (id: string) => ({ id: `site:${F.HOST}:${id}`, host: F.HOST, url: `${F.BASE}/${id}` });
const NOW = new Date("2026-12-06T00:00:00Z");
/** A small database, and no waiting: what most tests want. */
const quick: SitesOptions = { dbBytes: async () => 50 * 1024 * 1024, sleep: async () => {} };

test("JSON-LD: @graph, a country code, salary, experience, canonical URL", () => {
  const p = readJobPage(F.graphPage("1"), ref("jobs/1?utm=feed"));
  assert.equal(p.postings, 1);
  const j = p.job!;
  assert.equal(j.id, "site:careers.acme.com:jobs/1?utm=feed");
  assert.equal(j.ats, "site");
  assert.equal(j.slug, F.HOST);
  assert.equal(j.title, "Backend Engineer");
  assert.equal(j.company, "Acme Technologies Pvt Ltd");
  assert.equal(j.location, "Bangalore, Karnataka, India");
  assert.deepEqual(j.cities, ["Bengaluru"]);
  assert.equal(j.remote, false);
  assert.equal(j.employment_type, "Full time");
  assert.equal(j.salary, "INR 20,00,000–30,00,000 per year");
  assert.equal(j.experience_min, 3);
  assert.equal(j.published_at, "2026-11-20T00:00:00.000Z");
  assert.equal(p.validThrough, "2027-01-30T18:30:00.000Z");
  assert.match(j.description, /^Build payment services in Java & Go\.\n- 3\+ years/);
  assert.equal(j.url, `${F.BASE}/jobs/1`, "the canonical link, made absolute");
  assert.equal(j.apply_url, `${F.BASE}/jobs/1?utm=feed`, "the page read");
});

test("JSON-LD: a list, a Country object, months of experience, a fixed salary, two offices", () => {
  const j = readJobPage(F.arrayPage, ref("jobs/2")).job!;
  assert.equal(j.title, "Data Analyst");
  assert.equal(j.company, "Acme");
  assert.equal(j.location, "Gurgaon, India; Singapore, SG");
  assert.deepEqual(j.cities, ["Gurugram"]);
  assert.equal(j.experience_min, 3);
  assert.equal(j.salary, "INR 50,000 per month");
  assert.equal(j.employment_type, "Part time");
});

test("JSON-LD: remote open to India; outside India is null; broken blocks skipped", () => {
  const r = readJobPage(F.remotePage, ref("jobs/3")).job!;
  assert.equal(r.location, "Remote - India");
  assert.equal(r.remote, true);
  assert.equal(r.workplace, "remote");
  assert.deepEqual(r.cities, []);

  const london = readJobPage(F.londonPage, ref("jobs/9"));
  assert.equal(london.postings, 1);
  assert.equal(london.job, null, "not in India");
  assert.equal(readJobPage(F.delhiNyPage, ref("jobs/8")).job, null, "Delhi, NY, US is not Delhi");

  assert.equal(jobPostings(F.messyPage).length, 1, "the block with a trailing comma is skipped");
  const qa = readJobPage(F.messyPage, ref("jobs/7")).job!;
  assert.equal(qa.title, "QA Engineer");
  assert.deepEqual(qa.cities, ["Pune"]);
  assert.match(qa.description, /Test the app\. Manual and automated\./);

  assert.equal(readJobPage(F.plainPage, ref("about")).postings, 0);
});

test("site ids: path and query, ':' encoded; the adapter reads one page and lists nothing", async () => {
  assert.equal(siteJobId(F.HOST, `${F.BASE}/jobs/1?loc=blr:north#apply`), "jobs/1?loc=blr%3Anorth");
  assert.equal(siteJobId(F.HOST, "https://elsewhere.com/jobs/1"), null);
  assert.equal(siteJobId(F.HOST, `${F.BASE}/`), null);
  assert.deepEqual(parseJobId("site:careers.acme.com:jobs/1?loc=blr%3Anorth"), { ats: "site", slug: F.HOST, jobId: "jobs/1?loc=blr%3Anorth" });

  const http = new FakeHttp({ [`${F.BASE}/jobs/1`]: F.graphPage("1"), [`${F.BASE}/jobs/9`]: F.londonPage, [`${F.BASE}/jobs/6`]: [403, F.challenge] });
  assert.equal((await ADAPTERS.site.get(F.HOST, "jobs/1", http))?.title, "Backend Engineer");
  assert.match(http.inits[0]!.headers!.accept!, /text\/html/);
  assert.equal(await ADAPTERS.site.get(F.HOST, "jobs/9", http), null, "not in India");
  assert.equal(await ADAPTERS.site.get(F.HOST, "jobs/5", http), null, "gone (404)");
  await assert.rejects(ADAPTERS.site.get(F.HOST, "jobs/6", http), /refused/);
  await assert.rejects(ADAPTERS.site.list(F.HOST, http), /npm run sites/);
  assert.equal(ADAPTERS.site.boardUrl(F.HOST), `${F.BASE}/`);
});

test("sitemaps: index and urlset parsed; a conditional request answered 304; gzip unpacked", async () => {
  const idx = parseSitemap(F.sitemapIndex([`${F.BASE}/a.xml`, `${F.BASE}/b.xml.gz`]))!;
  assert.equal(idx.kind, "index");
  assert.deepEqual(idx.entries.map((e) => e.loc), [`${F.BASE}/a.xml`, `${F.BASE}/b.xml.gz`]);
  const set = parseSitemap(F.urlset([["/jobs/1", "2026-11-20"]]))!;
  assert.deepEqual(set, { kind: "urlset", entries: [{ loc: `${F.BASE}/jobs/1`, lastmod: "2026-11-20" }] });
  assert.equal(parseSitemap(F.plainPage), null);

  const url = `${F.BASE}/b.xml.gz`;
  const http = new FakeHttp({
    [url]: (init: HttpInit) =>
      init.headers?.["if-none-match"] === '"v1"'
        ? new Answer(304, "")
        : new Answer(200, gzipSync(F.urlset([["/jobs/1", "2026-11-20"]])), { etag: '"v1"', "last-modified": "Fri, 20 Nov 2026 00:00:00 GMT" }),
  });
  const first = await readSitemap(url, http, null);
  assert.equal(first.status, "changed");
  if (first.status !== "changed") return;
  assert.equal(first.sitemap.entries.length, 1);
  assert.deepEqual(first.validators, { etag: '"v1"', last_modified: "Fri, 20 Nov 2026 00:00:00 GMT" });
  assert.equal((await readSitemap(url, http, first.validators)).status, "unchanged");
  assert.equal(http.inits[1]!.headers!["if-modified-since"], "Fri, 20 Nov 2026 00:00:00 GMT");
  assert.equal((await readSitemap(url, new FakeHttp({ [url]: [200, F.challenge] }), null)).status, "refused");
  await assert.rejects(readSitemap(url, new FakeHttp({ [url]: [500, "oops"] }), null), /HTTP 500/);
});

test("robots.txt: this reader's own group wins over *; longest rule wins; wildcards and $", () => {
  const mine = parseRobots(F.robots, "openroles-india-mcp");
  assert.equal(mine.delay, 1);
  assert.equal(robotsAllow(mine, "/jobs/private-equity"), false);
  assert.equal(robotsAllow(mine, "/internal/x"), true, "the * group does not apply when one names this reader");
  const any = parseRobots(F.robots, "somebot");
  assert.equal(robotsAllow(any, "/internal/x"), false);
  assert.equal(robotsAllow(any, "/internal/jobs/"), true, "the longer allow wins");
  assert.equal(robotsAllow(any, "/internal/jobs/1"), false, "$ ends the pattern");
  assert.equal(robotsAllow(parseRobots("User-agent: *\nDisallow: /*?print=", "x"), "/jobs/1?print=1"), false);
  assert.equal(robotsAllow(parseRobots("User-agent: *\nDisallow:", "x"), "/anything"), true);
});

const SITE: SiteEntry = checkSite({ host: F.HOST, name: "Acme", sitemaps: [`${F.BASE}/sitemap_index.xml`], job_pattern: "/jobs/\\d+$" });

/** A sitemap file that answers 304 when asked with its current ETag. */
function file(body: () => string, etag: () => string, gzip = false) {
  return (init: HttpInit) =>
    init.headers?.["if-none-match"] === etag() ? new Answer(304, "") : new Answer(200, gzip ? gzipSync(body()) : body(), { etag: etag() });
}

test("sites: pass 1 reads the new pages; pass 2 reads nothing new; a changed sitemap reads only new pages", async () => {
  const store = await Store.open(":memory:", { now: () => NOW });
  let urls: [string, string][] = [
    ["/jobs/1", "2026-11-20"],
    ["/jobs/2", "2026-11-20"],
    ["/jobs/3", "2026-11-21"],
    ["/jobs/4", "2026-11-22"],
    ["/about", "2026-11-01"],
  ];
  let jobsTag = '"j1"';
  const routes: Record<string, unknown> = {
    [`${F.BASE}/sitemap_index.xml`]: file(() => F.sitemapIndex([`${F.BASE}/sitemap-jobs.xml.gz`]), () => '"i1"'),
    [`${F.BASE}/sitemap-jobs.xml.gz`]: file(() => F.urlset(urls), () => jobsTag, true),
    [`${F.BASE}/robots.txt`]: "User-agent: *\nAllow: /\n",
    [`${F.BASE}/jobs/1`]: F.graphPage("1"),
    [`${F.BASE}/jobs/2`]: F.londonPage,
    [`${F.BASE}/jobs/3`]: F.plainPage,
    [`${F.BASE}/jobs/4`]: F.expiredPage,
    [`${F.BASE}/jobs/5`]: F.remotePage,
  };
  const http = new FakeHttp(routes);

  const one = await refreshSites(store, [SITE], http, quick);
  assert.equal(one.read, 1);
  assert.equal(one.sitemaps_read, 2);
  assert.equal(one.pages_read, 4, "the four job pages; /about is not a job page");
  assert.ok(!http.calls.includes(`${F.BASE}/about`));
  assert.equal(one.open_jobs, 1);
  assert.equal(one.added, 1);
  const j = (await store.job("site:careers.acme.com:jobs/1"))!;
  assert.equal(j.company, "Acme", "the list's name, as for ATS boards");
  assert.deepEqual(j.cities, ["Bengaluru"]);
  assert.equal(await store.job("site:careers.acme.com:jobs/4"), null, "past its validThrough: dropped");
  const run = (await store.lastRun("sites"))!.stats as { pages_read: number; mb: number };
  assert.equal(run.pages_read, 4);
  assert.equal(run.mb, 50);

  // Pass 2: both sitemaps answer 304, so no page, not even robots.txt, is asked for.
  http.calls = [];
  http.inits = [];
  const two = await refreshSites(store, [SITE], http, quick);
  assert.deepEqual(http.calls, [`${F.BASE}/sitemap_index.xml`, `${F.BASE}/sitemap-jobs.xml.gz`]);
  assert.equal(http.inits[0]!.headers!["if-none-match"], '"i1"', "a conditional request");
  assert.equal(two.sitemaps_unchanged, 2);
  assert.equal(two.pages_read, 0);
  assert.equal(two.open_jobs, 1, "the job stands on the stored URL list");
  assert.equal(two.closed, 0);
  assert.equal(two.written, 0, "restored from the index, the job is unchanged");

  // Pass 3: the sitemap changes. /jobs/2 (not in India) moved its lastmod: still not read again;
  // /jobs/1 kept its lastmod: not read; /jobs/5 is new: read.
  urls = [
    ["/jobs/1", "2026-11-20"],
    ["/jobs/2", "2026-12-01"],
    ["/jobs/3", "2026-11-21"],
    ["/jobs/4", "2026-11-22"],
    ["/jobs/5", "2026-11-28"],
  ];
  jobsTag = '"j2"';
  http.calls = [];
  const three = await refreshSites(store, [SITE], http, quick);
  assert.deepEqual(
    http.calls.filter((u) => u.includes("/jobs/")),
    [`${F.BASE}/jobs/5`],
  );
  assert.equal(three.open_jobs, 2);
  assert.equal(three.added, 1);

  // Pass 4: /jobs/1's lastmod moves: it is read again, and still open.
  urls = urls.map(([p, m]) => [p, p === "/jobs/1" ? "2026-12-05" : m]);
  jobsTag = '"j3"';
  http.calls = [];
  const four = await refreshSites(store, [SITE], http, quick);
  assert.deepEqual(
    http.calls.filter((u) => u.includes("/jobs/")),
    [`${F.BASE}/jobs/1`],
  );
  assert.equal(four.open_jobs, 2);
  assert.equal(four.closed, 0);
  await store.close();
});

test("sites: a URL gone from the sitemap closes its job once a second read agrees; a stored job past validThrough closes unread", async () => {
  let now = NOW;
  const store = await Store.open(":memory:", { now: () => now });
  let urls: [string, string][] = [["/jobs/1", "2026-11-20"]];
  let n = 0;
  const http = new FakeHttp({
    [`${F.BASE}/sitemap_index.xml`]: () => new Answer(200, F.urlset(urls), { etag: `"${++n}"` }),
    [`${F.BASE}/jobs/1`]: F.graphPage("1"),
    [`${F.BASE}/jobs/2`]: F.graphPage("2", { title: "Frontend Engineer", validThrough: "2026-12-10" }),
  });
  assert.equal((await refreshSites(store, [SITE], http, quick)).open_jobs, 1);

  urls = [];
  const held = await refreshSites(store, [SITE], http, quick);
  assert.deepEqual(held.held, ["careers.acme.com (1 jobs)"], "a sitemap that suddenly lists nothing is not believed at once");
  assert.equal((await store.job("site:careers.acme.com:jobs/1"))!.closed_at, null);
  const closed = await refreshSites(store, [SITE], http, quick);
  assert.equal(closed.closed, 1);
  assert.notEqual((await store.job("site:careers.acme.com:jobs/1"))!.closed_at, null);

  // Listed again: open again, without reading the page (its lastmod did not move).
  urls = [["/jobs/1", "2026-11-20"], ["/jobs/2", "2026-11-25"]];
  http.calls = [];
  const back = await refreshSites(store, [SITE], http, quick);
  assert.equal(back.reopened, 1);
  assert.ok(!http.calls.includes(`${F.BASE}/jobs/1`));
  assert.equal(back.open_jobs, 2);

  // Past /jobs/2's validThrough it closes, with no page read.
  now = new Date("2026-12-12T00:00:00Z");
  http.calls = [];
  const expired = await refreshSites(store, [SITE], http, quick);
  assert.equal(expired.closed, 1);
  assert.ok(!http.calls.includes(`${F.BASE}/jobs/2`));
  assert.notEqual((await store.job("site:careers.acme.com:jobs/2"))!.closed_at, null);
  await store.close();
});

test("sites: a refusal is counted and never worked around; after 3 in a row the site is skipped and its jobs close", async () => {
  const store = await Store.open(":memory:", { now: () => NOW });
  const index = `${F.BASE}/sitemap_index.xml`;
  const routes: Record<string, unknown> = { [index]: F.urlset([["/jobs/1", "2026-11-20"]]), [`${F.BASE}/jobs/1`]: F.graphPage("1") };
  const http = new FakeHttp(routes);
  assert.equal((await refreshSites(store, [SITE], http, quick)).open_jobs, 1);

  for (const [i, answer] of [[403, "Forbidden"], [200, F.challenge], [429, "slow down"]].entries()) {
    routes[index] = answer;
    http.calls = [];
    http.inits = [];
    const r = await refreshSites(store, [SITE], http, quick);
    assert.equal(r.refused.length, 1, `pass ${i + 1}: refused`);
    assert.deepEqual(http.calls, [index], "one request, never retried another way");
    assert.deepEqual(Object.keys(http.inits[0]!.headers!).sort(), ["accept"], "no other headers or user agent tried");
    if (i < 2) assert.equal((await store.job("site:careers.acme.com:jobs/1"))!.closed_at, null, "jobs stay while the site may come back");
  }
  assert.notEqual((await store.job("site:careers.acme.com:jobs/1"))!.closed_at, null, "dropped after 3: its jobs close");
  assert.match((await store.companies({ ats: "site", min_open_jobs: 0 })).companies[0]!.error!, /refused: .*3 in a row/);

  routes[index] = F.urlset([["/jobs/1", "2026-11-20"]]);
  http.calls = [];
  const skipped = await refreshSites(store, [SITE], http, quick);
  assert.deepEqual(skipped.skipped, [F.HOST]);
  assert.deepEqual(http.calls, [], "not read again");
  await store.close();
});

test("sites: a page that refuses ends the pass with nothing written; robots.txt is obeyed", async () => {
  const store = await Store.open(":memory:", { now: () => NOW });
  const index = `${F.BASE}/sitemap_index.xml`;
  const http = new FakeHttp({
    [index]: F.urlset([["/jobs/1", "2026-11-22"], ["/jobs/2", "2026-11-21"], ["/jobs/3", "2026-11-20"]]),
    [`${F.BASE}/robots.txt`]: "User-agent: *\nDisallow: /jobs/3\n",
    [`${F.BASE}/jobs/1`]: F.graphPage("1"),
    [`${F.BASE}/jobs/2`]: [503, F.challenge],
  });
  const r = await refreshSites(store, [SITE], http, quick);
  assert.equal(r.refused.length, 1);
  assert.match(r.refused[0]!, /bot challenge/);
  assert.equal(await store.job("site:careers.acme.com:jobs/1"), null, "nothing written for a refused pass");
  assert.ok(!http.calls.includes(`${F.BASE}/jobs/3`));

  http.routes[`${F.BASE}/jobs/2`] = F.arrayPage;
  http.calls = [];
  const ok = await refreshSites(store, [SITE], http, quick);
  assert.equal(ok.open_jobs, 2);
  assert.equal(ok.pages_disallowed, 1);
  assert.ok(!http.calls.includes(`${F.BASE}/jobs/3`), "disallowed by robots.txt: never read");
  await store.close();
});

test("sites: at most maxPages pages a pass, newest first; the rest wait for the next pass", async () => {
  const store = await Store.open(":memory:", { now: () => NOW });
  const routes: Record<string, unknown> = {
    [`${F.BASE}/sitemap_index.xml`]: file(() => F.urlset([1, 2, 3, 4, 5].map((i) => [`/jobs/${i}`, `2026-11-2${i}`])), () => '"s1"'),
  };
  for (const i of [1, 2, 3, 4, 5]) routes[`${F.BASE}/jobs/${i}`] = F.graphPage(String(i), { title: `Engineer ${i}` });
  const http = new FakeHttp(routes);
  const one = await refreshSites(store, [SITE], http, { ...quick, maxPages: 2 });
  assert.equal(one.pages_read, 2);
  assert.equal(one.pages_waiting, 3);
  assert.deepEqual(
    http.calls.filter((u) => u.includes("/jobs/")),
    [`${F.BASE}/jobs/5`, `${F.BASE}/jobs/4`],
  );
  http.calls = [];
  const two = await refreshSites(store, [SITE], http, { ...quick, maxPages: 2 });
  assert.equal(two.sitemaps_unchanged, 1);
  assert.deepEqual(
    http.calls.filter((u) => u.includes("/jobs/")),
    [`${F.BASE}/jobs/3`, `${F.BASE}/jobs/2`],
    "the sitemap did not change, yet the pages left waiting are read",
  );
  assert.equal(two.open_jobs, 4);
  await store.close();
});

test("sites: over the space limit no page is read, but sitemaps still close jobs", async () => {
  const store = await Store.open(":memory:", { now: () => NOW });
  let urls: [string, string][] = [["/jobs/1", "2026-11-20"], ["/jobs/2", "2026-11-21"]];
  const http = new FakeHttp({
    [`${F.BASE}/sitemap_index.xml`]: () => F.urlset(urls),
    [`${F.BASE}/jobs/1`]: F.graphPage("1"),
    [`${F.BASE}/jobs/2`]: F.graphPage("2", { title: "Frontend Engineer" }),
    [`${F.BASE}/jobs/3`]: F.graphPage("3", { title: "SRE" }),
  });
  assert.equal((await refreshSites(store, [SITE], http, quick)).open_jobs, 2);

  urls = [["/jobs/1", "2026-11-20"], ["/jobs/3", "2026-11-30"]];
  http.calls = [];
  const full = await refreshSites(store, [SITE], http, { ...quick, dbBytes: async () => 421 * 1024 * 1024 });
  assert.match(full.space_guard!, /421 MB, over 420 MB: no pages read/);
  assert.equal(full.pages_read, 0);
  assert.equal(full.pages_waiting, 1);
  assert.deepEqual(http.calls, [`${F.BASE}/sitemap_index.xml`]);
  assert.equal(full.closed, 1, "/jobs/2 left the sitemap");
  assert.equal(full.open_jobs, 1);
  await store.close();
});

test("sites: the lock keeps two passes from overlapping; a finished one bumps the index version", async () => {
  const store = await Store.open(":memory:", { now: () => NOW });
  const http = new FakeHttp({ [`${F.BASE}/sitemap_index.xml`]: F.urlset([]) });
  const kv = new MemoryKv();
  await kv.set(SITES_LOCK, "2026-12-05T23:00:00.000Z other", { ex: 3600, nx: true });
  const skipped = await refreshSites(store, [SITE], http, { ...quick, kv });
  assert.match(skipped.note!, /another pass holds lock:sites/);
  assert.deepEqual(http.calls, []);
  await kv.del(SITES_LOCK);
  const done = await refreshSites(store, [SITE], http, { ...quick, kv });
  assert.equal(done.read, 1);
  assert.equal(await kv.get(INDEX_VERSION), (await store.lastRun("sites"))!.finished_at);
  assert.equal(await kv.get(SITES_LOCK), null);
  const soon = await refreshSites(store, [SITE], http, { ...quick, minGapMinutes: 60 });
  assert.match(soon.note!, /the last pass started 0 minutes ago/);
  await store.close();
});

test("sites.json entries are checked", () => {
  assert.throws(() => checkSite({ host: "https://careers.acme.com", name: "Acme", sitemaps: [`${F.BASE}/s.xml`], job_pattern: "/jobs/" }), /bare host/);
  assert.throws(() => checkSite({ host: F.HOST, name: "Acme", sitemaps: [], job_pattern: "/jobs/" }), /sitemaps/);
  assert.throws(() => checkSite({ host: F.HOST, name: "Acme", sitemaps: [`${F.BASE}/s.xml`], job_pattern: "(" }), /not a regex/);
  assert.equal(checkSite({ host: "Careers.Acme.com", name: " Acme ", sitemaps: [`${F.BASE}/s.xml`], job_pattern: "/jobs/" }).host, F.HOST);
});
