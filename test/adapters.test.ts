import assert from "node:assert/strict";
import { test } from "node:test";
import { slugsFor } from "../src/ats/common.ts";
import { ADAPTERS, jobFromUrl, parseJobId } from "../src/ats/index.ts";
import { leverForm } from "../src/ats/lever.ts";
import { formFlags } from "../src/form-flags.ts";
import { FakeHttp } from "./helpers.ts";
import * as F from "./fixtures.ts";

test("greenhouse: India jobs only, dated by first publication, form questions", async () => {
  const http = new FakeHttp({
    [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard,
    [`${F.GH}/acme/jobs/101?questions=true`]: F.greenhouseQuestions,
  });
  const l = await ADAPTERS.greenhouse.list("acme", http);
  assert.equal(l?.total, 2);
  assert.equal(l?.company, "Acme India");
  const [j] = l!.jobs;
  assert.equal(l!.jobs.length, 1);
  assert.equal(j!.id, "greenhouse:acme:101");
  assert.equal(j!.title, "Software Engineer - Backend");
  assert.deepEqual(j!.cities, ["Bengaluru"]);
  assert.equal(j!.published_at, "2026-11-18T10:00:00.000Z");
  assert.equal(j!.employment_type, "Full-time");
  assert.equal(j!.experience_min, 2);
  assert.equal(j!.experience_max, 5);
  assert.match(j!.description, /^Build payments/);

  const form = await ADAPTERS.greenhouse.form!("acme", "101", http);
  assert.deepEqual(form, [
    { label: "Resume/CV", required: true, type: "file" },
    { label: "Are you currently based in Bengaluru?", required: true, type: "single_select", options: ["Yes", "No"], help: "We work from the office." },
  ]);
  assert.equal(await ADAPTERS.greenhouse.list("missing", http), null);
});

test("lever: country code, salary in lakhs, and a board that fails throws", async () => {
  const http = new FakeHttp({ [`${F.LEVER}/acme?mode=json`]: F.leverBoard, [`${F.LEVER}/down?mode=json`]: [503, "busy"] });
  const l = await ADAPTERS.lever.list("acme", http);
  assert.equal(l?.jobs.length, 1);
  const j = l!.jobs[0]!;
  assert.equal(j.id, `lever:acme:${F.LEVER_ID}`);
  assert.equal(j.company, "");
  assert.deepEqual(j.cities, ["Hyderabad"]);
  assert.equal(j.workplace, "hybrid");
  assert.equal(j.salary, "INR 20,00,000–30,00,000 per year");
  assert.equal(j.experience_min, 3);
  assert.equal(j.published_at, "2026-11-20T00:53:20.000Z");
  await assert.rejects(ADAPTERS.lever.list("down", http), /HTTP 503/);
});

test("lever form: labelled inputs plus the employer's own questions from the cards JSON", () => {
  assert.deepEqual(leverForm(F.leverApplyHtml), [
    { label: "Resume/CV", required: true, type: "file" },
    { label: "Full name", required: true, type: "text" },
    { label: "Current company", required: false, type: "text" },
    { label: "What is your Expected CTC?", required: true, type: "text" },
    { label: "How many days of your Notice period?", required: true, type: "single_select", options: ["Immediate Joiner", "15-30 Days"] },
  ]);
});

test("ashby: unlisted and foreign jobs dropped, address counts, form via GraphQL", async () => {
  const http = new FakeHttp({
    [`${F.ASHBY}/acme?includeCompensation=true`]: F.ashbyBoard,
    "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting": F.ashbyForm,
  });
  const l = await ADAPTERS.ashby.list("acme", http);
  assert.equal(l?.total, 3);
  assert.equal(l?.jobs.length, 1);
  const j = l!.jobs[0]!;
  assert.deepEqual(j.cities, ["Bengaluru", "Delhi"]);
  assert.equal(j.workplace, "onsite");
  assert.equal(j.salary, "₹30L – ₹45L");
  assert.equal((await ADAPTERS.ashby.get("acme", F.ASHBY_ID, http))?.title, "AI Engineer");
  assert.equal(await ADAPTERS.ashby.get("acme", "nope", http), null);
  const form = await ADAPTERS.ashby.form!("acme", F.ASHBY_ID, http);
  assert.deepEqual(form, [
    { label: "Name", required: true, type: "text" },
    { label: "Do you need visa sponsorship?", required: true, type: "single_select", options: ["Yes", "No"], help: "We sponsor no visas." },
  ]);
});

test("smartrecruiters: India pages only, paged, description filled per posting", async () => {
  const page1 = Array.from({ length: 100 }, (_, i) => F.srPosting(String(1000 + i)));
  const http = new FakeHttp({
    [`${F.SR}/acme/postings?limit=1`]: { totalFound: 450, content: [] },
    [`${F.SR}/acme/postings?country=in&limit=100&offset=0`]: { totalFound: 101, content: page1 },
    [`${F.SR}/acme/postings?country=in&limit=100&offset=100`]: { totalFound: 101, content: [F.srPosting("2000")] },
    [`${F.SR}/acme/postings/2000`]: F.srDetail("2000"),
  });
  const l = await ADAPTERS.smartrecruiters.list("acme", http);
  assert.equal(l?.total, 450);
  assert.equal(l?.jobs.length, 101);
  assert.equal(l?.company, "Acme Group");
  const last = l!.jobs.at(-1)!;
  assert.equal(last.description, "");
  assert.equal(last.seniority, "Associate");
  assert.equal(last.workplace, "hybrid");
  const full = await ADAPTERS.smartrecruiters.complete!(last, http);
  assert.match(full.description, /Spring Boot services/);
  assert.equal(full.experience_min, 2);
  assert.equal(full.url, "https://jobs.smartrecruiters.com/Acme/2000-java-developer");
  assert.equal(ADAPTERS.smartrecruiters.form, undefined);
});

test("workable: one call with descriptions; remote via telecommuting", async () => {
  const http = new FakeHttp({ [`${F.WORKABLE}/acme?details=true`]: F.workableAccount });
  const l = await ADAPTERS.workable.list("acme", http);
  assert.equal(l?.company, "Acme Labs");
  assert.equal(l?.jobs.length, 1);
  const j = l!.jobs[0]!;
  assert.equal(j.id, "workable:acme:AB12CD34EF");
  assert.equal(j.company, "Acme Labs");
  assert.deepEqual(j.cities, ["Pune"]);
  assert.equal(j.remote, true);
  assert.equal(j.experience_min, 4);
  assert.equal(j.published_at, "2026-11-20T00:00:00.000Z");
});

test("recruitee: India offers, salary, and the form with standard and open questions", async () => {
  const http = new FakeHttp({ "https://acme.recruitee.com/api/offers/": F.recruiteeOffers });
  const l = await ADAPTERS.recruitee.list("acme", http);
  assert.equal(l?.jobs.length, 1);
  const j = l!.jobs[0]!;
  assert.deepEqual(j.cities, ["Chennai"]);
  assert.equal(j.salary, "INR 12,00,000–18,00,000 year");
  assert.equal(j.seniority, "Mid level");
  assert.equal(j.published_at, "2026-11-21T09:30:00.000Z");
  assert.equal((await ADAPTERS.recruitee.get("acme", "python-developer", http))?.id, "recruitee:acme:777");
  const form = await ADAPTERS.recruitee.form!("acme", "777", http);
  assert.deepEqual(form, [
    { label: "CV / resume", required: true, type: "file" },
    { label: "Cover letter", required: false, type: "file" },
    { label: "What country do you currently live in?", required: true, type: "text" },
    { label: "I confirm the details are true", required: true, type: "boolean" },
    { label: "Tell us about a project", required: false, type: "long_text" },
  ]);
  assert.deepEqual(
    formFlags(form!).map((f) => f.kind),
    ["residency", "declaration"],
  );
});

test("job ids and careers links", () => {
  assert.deepEqual(parseJobId("greenhouse:databricks:7654321"), { ats: "greenhouse", slug: "databricks", jobId: "7654321" });
  assert.throws(() => parseJobId("naukri:x:1"), /not a job id/);
  assert.deepEqual(jobFromUrl(`https://jobs.lever.co/cred/${F.LEVER_ID}/apply`), { ats: "lever", slug: "cred", jobId: F.LEVER_ID });
  assert.deepEqual(jobFromUrl("https://job-boards.greenhouse.io/groww/jobs/7012345?gh_src=x"), { ats: "greenhouse", slug: "groww", jobId: "7012345" });
  assert.deepEqual(jobFromUrl("https://boards.greenhouse.io/embed/job_app?for=inmobi&token=6012345"), { ats: "greenhouse", slug: "inmobi", jobId: "6012345" });
  assert.deepEqual(jobFromUrl("https://jobs.smartrecruiters.com/BoschGroup/744000163221140-sap-gts-consultant"), {
    ats: "smartrecruiters",
    slug: "BoschGroup",
    jobId: "744000163221140",
  });
  assert.deepEqual(jobFromUrl("https://apply.workable.com/acme/j/AB12CD34EF/"), { ats: "workable", slug: "acme", jobId: "AB12CD34EF" });
  assert.deepEqual(jobFromUrl("https://acme.recruitee.com/o/python-developer"), { ats: "recruitee", slug: "acme", jobId: "python-developer" });
  assert.equal(jobFromUrl("https://www.naukri.com/job-listings-x"), null);
});

test("slugsFor guesses board names", () => {
  assert.deepEqual(slugsFor("Tata 1mg Technologies"), ["tata1mgtechnologies", "tata-1mg-technologies", "tata1mg", "tata-1mg"]);
  assert.deepEqual(slugsFor("CRED"), ["cred"]);
  assert.deepEqual(slugsFor("Infra.Market"), ["inframarket"]);
  assert.deepEqual(slugsFor("Byju's"), ["byjus"]);
});

test("workday: filtered to India by the site's own facet, every page read; each posting read once in full", async () => {
  const http = new FakeHttp({
    [`${F.WD}/jobs`]: F.workdayList,
    [`${F.WD}/job/Software-Engineer_JR1000`]: F.workdayDetail,
    "https://nosuch.wd5.myworkdayjobs.com/wday/cxs/nosuch/External/jobs": [422, "<html>"],
  });
  const l = await ADAPTERS.workday.list("acme/wd5/External", http);
  assert.equal(l?.total, 61, "the whole site's total");
  assert.equal(l?.jobs.length, 21, "both pages of India jobs, though the second states total 0");
  const first = l!.jobs[0]!;
  assert.equal(first.id, "workday:acme/wd5/External:Software-Engineer_JR1000");
  assert.equal(first.url, "https://acme.wd5.myworkdayjobs.com/External/job/Software-Engineer_JR1000");
  assert.equal(first.description, "", "the list carries no description");
  assert.ok(first.published_at, "Posted Yesterday is a date");
  assert.equal(l!.jobs[1]!.published_at, null, "Posted 30+ Days Ago is not");

  const full = await ADAPTERS.workday.complete!(first, http);
  assert.equal(full.published_at, "2026-12-04T00:00:00.000Z");
  assert.equal(full.location, "India, Bengaluru; India, Remote", "its India locations only");
  assert.deepEqual(full.cities, ["Bengaluru"]);
  assert.equal(full.remote, true);
  assert.equal(full.experience_min, 3);
  assert.match(full.description, /^Build agents\./);
  assert.equal(full.employment_type, "Full time");
  assert.equal(full.apply_url, "https://acme.wd5.myworkdayjobs.com/External/job/India-Bengaluru/Software-Engineer_JR1000/apply");
  assert.equal(await ADAPTERS.workday.get("acme/wd5/External", "Gone_JR9", http), null);
  assert.equal(await ADAPTERS.workday.list("nosuch/wd5/External", http), null, "an unknown tenant answers 422: no board");
  assert.throws(() => ADAPTERS.workday.boardUrl("acme"), /not a Workday board/);
});

test("workday: a site whose facets name no Indian place lists no India jobs, without reading further", async () => {
  const http = new FakeHttp({ [`${F.WD}/jobs`]: { total: 5, jobPostings: [], facets: [{ facetParameter: "locations", values: [{ descriptor: "Berlin", id: "b" }] }] } });
  const l = await ADAPTERS.workday.list("acme/wd5/External", http);
  assert.deepEqual([l?.total, l?.jobs.length], [5, 0]);
  assert.equal(http.calls.length, 1);
});

test("personio: India offices only, experience band, salary and the combined description", async () => {
  const http = new FakeHttp({ "https://acme.jobs.personio.de/xml?language=en": F.personioFeed });
  const l = await ADAPTERS.personio.list("acme", http);
  assert.deepEqual([l?.company, l?.total, l?.jobs.length], ["Acme GmbH", 2, 1]);
  const j = l!.jobs[0]!;
  assert.equal(j.id, "personio:acme:501");
  assert.equal(j.location, "Bengaluru");
  assert.deepEqual(j.cities, ["Bengaluru"]);
  assert.deepEqual([j.experience_min, j.experience_max], [2, 4]);
  assert.equal(j.salary, "INR 18,00,000–24,00,000 yearly");
  assert.match(j.description, /Build pipelines & dashboards\./);
  assert.equal(j.published_at, "2026-11-26T13:59:59.000Z");
  assert.equal((await ADAPTERS.personio.get("acme", "501", http))?.title, "Data Engineer");
  assert.equal(await ADAPTERS.personio.list("missing", http), null);
});

test("teamtailor: India locations by country, remote status, date from the feed", async () => {
  const http = new FakeHttp({ "https://acme.teamtailor.com/jobs.rss": F.teamtailorFeed });
  const l = await ADAPTERS.teamtailor.list("acme", http);
  assert.deepEqual([l?.company, l?.total, l?.jobs.length], ["Acme", 2, 1]);
  const j = l!.jobs[0]!;
  assert.equal(j.id, "teamtailor:acme:8845258");
  assert.deepEqual(j.cities, ["Pune"]);
  assert.equal(j.workplace, "hybrid");
  assert.equal(j.department, "Customer Success");
  assert.equal(j.experience_min, 3);
  assert.equal(j.published_at, "2026-12-04T21:43:09.000Z");
  assert.match(j.description, /^Help customers\./);
  assert.equal((await ADAPTERS.teamtailor.get("acme", "8845258", http))?.title, "Customer Success Manager");
  assert.equal(await ADAPTERS.teamtailor.get("acme", "8845259", http), null, "not in India");
});

test("careers links for Workday, Personio and Teamtailor", () => {
  assert.deepEqual(jobFromUrl("https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/India-Bengaluru/Safety-Assessor_JR2029176"), {
    ats: "workday",
    slug: "nvidia/wd5/NVIDIAExternalCareerSite",
    jobId: "Safety-Assessor_JR2029176",
  });
  assert.deepEqual(jobFromUrl("https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite/job/Safety-Assessor_JR2029176/apply"), {
    ats: "workday",
    slug: "nvidia/wd5/NVIDIAExternalCareerSite",
    jobId: "Safety-Assessor_JR2029176",
  });
  assert.deepEqual(parseJobId("workday:nvidia/wd5/NVIDIAExternalCareerSite:Safety-Assessor_JR2029176"), {
    ats: "workday",
    slug: "nvidia/wd5/NVIDIAExternalCareerSite",
    jobId: "Safety-Assessor_JR2029176",
  });
  assert.deepEqual(jobFromUrl("https://acme.jobs.personio.com/job/501?display=en"), { ats: "personio", slug: "acme", jobId: "501" });
  assert.deepEqual(jobFromUrl("https://acme.teamtailor.com/jobs/8845258-customer-success-manager"), { ats: "teamtailor", slug: "acme", jobId: "8845258" });
});
