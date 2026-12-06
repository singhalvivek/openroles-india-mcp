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

test("careers links for Personio and Teamtailor", () => {
  assert.deepEqual(jobFromUrl("https://acme.jobs.personio.com/job/501?display=en"), { ats: "personio", slug: "acme", jobId: "501" });
  assert.deepEqual(jobFromUrl("https://acme.teamtailor.com/jobs/8845258-customer-success-manager"), { ats: "teamtailor", slug: "acme", jobId: "8845258" });
});

test("keka: portal id read from the careers page, India by country name, experience field, salary in lakhs", async () => {
  const http = new FakeHttp({
    "https://acme.keka.com/careers/": F.kekaPage,
    [`https://acme.keka.com/careers/api/embedjobs/default/active/${F.KEKA_PORTAL}`]: F.kekaJobs,
    "https://missing.keka.com/careers/": F.kekaTenantNotFound,
    "https://down.keka.com/careers/": [503, "busy"],
  });
  const l = await ADAPTERS.keka.list("acme", http);
  assert.deepEqual([l?.company, l?.total, l?.jobs.length], ["Acme Money", 3, 1]);
  const j = l!.jobs[0]!;
  assert.equal(j.id, "keka:acme:148284");
  assert.equal(j.title, "Risk & Fraud Analyst");
  assert.equal(j.location, "Bengaluru, India");
  assert.deepEqual(j.cities, ["Bengaluru"]);
  assert.deepEqual([j.experience_min, j.experience_max], [2, 4]);
  assert.equal(j.salary, "INR 5,00,000–5,50,000");
  assert.equal(j.department, "Risk and Fraud");
  assert.equal(j.published_at, "2026-11-24T11:33:28.057Z");
  assert.equal(j.url, "https://acme.keka.com/careers/jobdetails/148284");
  assert.match(j.description, /^About the Role\n- Monitor transactions with SQL\.$/);
  assert.equal((await ADAPTERS.keka.get("acme", "148284", http))?.title, "Risk & Fraud Analyst");
  assert.equal(await ADAPTERS.keka.get("acme", "148175", http), null, "not in India");
  assert.equal(await ADAPTERS.keka.list("missing", http), null);
  assert.equal(await ADAPTERS.keka.list("nowhere", http), null, "404");
  await assert.rejects(ADAPTERS.keka.list("down", http), /HTTP 503/);
});

test("zoho: careers-page fields and the feed merged by id; the state field is not trusted for cities", async () => {
  const http = new FakeHttp({
    "https://acme.zohorecruit.in/jobs/Careers": F.zohoPage,
    "https://acme.zohorecruit.in/jobs/Careers/rss": F.zohoRss,
    "https://nofeed.zohorecruit.in/jobs/Careers": F.zohoPage,
    "https://nofeed.zohorecruit.in/jobs/Careers/rss": "Oops! It seems that the joblist has been removed.",
    "https://missing.zohorecruit.in/jobs/Careers": F.zohoMissing,
    "https://down.zohorecruit.in/jobs/Careers": F.zohoPage,
    "https://down.zohorecruit.in/jobs/Careers/rss": [502, "bad gateway"],
  });
  const l = await ADAPTERS.zoho.list("acme.zohorecruit.in", http);
  assert.deepEqual([l?.company, l?.total, l?.jobs.length], ["Acme Bank", 3, 2]);
  const [a, b] = l!.jobs;
  assert.equal(a!.id, "zoho:acme.zohorecruit.in:137501000018513119");
  assert.equal(a!.location, "Vijayawada, Bengaluru, India");
  assert.deepEqual(a!.cities, ["Vijayawada"]);
  assert.deepEqual([a!.experience_min, a!.experience_max], [0, 1]);
  assert.equal(a!.employment_type, "Full time");
  assert.equal(a!.department, "Sales");
  assert.equal(a!.published_at, "2026-09-23T00:00:00.000Z");
  assert.equal(a!.url, "https://acme.zohorecruit.in/jobs/Careers/137501000018513119/Executive---Liabilities");
  assert.match(a!.description, /Record every call in the CRM\./, "the feed's full description");
  // In the feed only: location from its text, date from its pubDate (India time).
  assert.equal(b!.title, "Content/Technical Writer");
  assert.deepEqual(b!.cities, ["Chennai"]);
  assert.equal(b!.experience_min, 3);
  assert.equal(b!.published_at, "2022-06-24T06:30:00.000Z");

  const nofeed = await ADAPTERS.zoho.list("nofeed.zohorecruit.in", http);
  assert.equal(nofeed?.jobs.length, 1);
  assert.equal(nofeed!.jobs[0]!.url, "https://nofeed.zohorecruit.in/jobs/Careers/137501000018513119/Executive---Liabilities");
  assert.match(nofeed!.jobs[0]!.description, /^Grow the bank's sales\./);
  assert.equal((await ADAPTERS.zoho.get("acme.zohorecruit.in", "137501000024445965", http))?.department, "Marketing");
  assert.equal(await ADAPTERS.zoho.get("acme.zohorecruit.in", "137501000018122257", http), null, "not in India");
  assert.equal(await ADAPTERS.zoho.list("missing.zohorecruit.in", http), null);
  await assert.rejects(ADAPTERS.zoho.list("down.zohorecruit.in", http), /HTTP 502/);
});

test("successfactors: the site's sitemal feed, India by country code, title without its location", async () => {
  const http = new FakeHttp({
    "https://careers.acme.com/sitemal.xml": F.sfFeed,
    "https://jobs.blocked.com/sitemal.xml": [403, F.cloudflareChallenge],
    "https://down.acme.com/sitemal.xml": [500, "error"],
  });
  const l = await ADAPTERS.successfactors.list("careers.acme.com", http);
  assert.deepEqual([l?.company, l?.total, l?.jobs.length], ["Acme", 3, 2]);
  const [a, b] = l!.jobs;
  assert.equal(a!.id, `successfactors:careers.acme.com:${F.SF_ID}`);
  assert.equal(a!.title, "Administrator - L3");
  assert.equal(a!.location, "Bengaluru, IND-29, IN, 560035");
  assert.deepEqual(a!.cities, ["Bengaluru"]);
  assert.deepEqual([a!.experience_min, a!.experience_max], [3, 5]);
  assert.equal(a!.description, "Run the admin desk. 3-5 years of experience.");
  assert.equal(a!.published_at, null, "the feed has no posting date");
  assert.equal(a!.url, `https://careers.acme.com/job/X-${F.SF_ID}/${F.SF_ID}/`);
  assert.equal(b!.title, "Deputy Manager & Lead");
  assert.deepEqual(b!.cities, [], "India by its country code alone");
  assert.equal(b!.department, null, "a job function of Yes is no department");
  assert.equal(b!.salary, "1,800,000");
  assert.equal((await ADAPTERS.successfactors.get("careers.acme.com", "1438119000", http))?.title, "Deputy Manager & Lead");
  assert.equal(await ADAPTERS.successfactors.get("careers.acme.com", "1377413357", http), null, "not in India");
  assert.equal(await ADAPTERS.successfactors.list("careers.nowhere.com", http), null);
  await assert.rejects(ADAPTERS.successfactors.list("jobs.blocked.com", http), /bot challenge/);
  await assert.rejects(ADAPTERS.successfactors.list("down.acme.com", http), /HTTP 500/);
});

test("oracle: India pages only, paged, description and other locations filled per job", async () => {
  const page1 = Array.from({ length: 200 }, (_, i) => F.oracleReq(String(350000 + i)));
  const http = new FakeHttp({
    [F.oracleList("limit=1,offset=0")]: F.oracleSearch(3094, [F.oracleReq("1")]),
    [F.oracleList("limit=200,offset=0,location=India,sortBy=POSTING_DATES_DESC")]: F.oracleSearch(202, page1),
    [F.oracleList("limit=200,offset=200,location=India,sortBy=POSTING_DATES_DESC")]: F.oracleSearch(202, [F.oracleReq("352764"), F.oracleReq("9", "Austin, TX, United States", "US")]),
    [`${F.ORACLE}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22352764%22,siteNumber=CX_45001`]: F.oracleDetail("352764"),
    "https://jpmc.fa.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=CX_1001,limit=1,offset=0": [
      504,
      "<HTML><HEAD><TITLE>Error</TITLE></HEAD></HTML>",
    ],
  });
  const l = await ADAPTERS.oracle.list(F.ORACLE_SLUG, http);
  assert.equal(l?.total, 3094);
  assert.equal(l?.jobs.length, 201);
  const last = l!.jobs.at(-1)!;
  assert.equal(last.id, `oracle:${F.ORACLE_SLUG}:352764`);
  assert.deepEqual(last.cities, ["Bengaluru"]);
  assert.equal(last.published_at, "2026-12-05T00:00:00.000Z");
  assert.equal(last.description, "");
  assert.equal(last.url, "https://eeho.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_45001/job/352764");
  const full = await ADAPTERS.oracle.complete!(last, http);
  assert.equal(full.description, "Acme brings together data and applications.\n\nServes as the main contact for individual contracts.\n\nLead escalations across Fusion Apps.");
  assert.equal(full.location, "BENGALURU, KARNATAKA, India; HYDERABAD, TELANGANA, India");
  assert.deepEqual(full.cities, ["Bengaluru", "Hyderabad"]);
  assert.deepEqual([full.experience_min, full.experience_max], [6, null]);
  assert.equal(full.department, "Services and Support");
  assert.equal(full.published_at, "2026-12-05T00:00:00.000Z", "the list's date is kept");
  assert.equal(await ADAPTERS.oracle.get(F.ORACLE_SLUG, "404404", http), null);
  assert.equal(await ADAPTERS.oracle.list("not-a-board", http), null);
  await assert.rejects(ADAPTERS.oracle.list("jpmc.fa.oraclecloud.com/CX_1001", http), /HTTP 504/);
});

test("eightfold: India search paged ten at a time, standardized locations, description per job", async () => {
  const search = (extra: string) => `${F.EF}/search?domain=qualcomm.com${extra}`;
  const page1 = Array.from({ length: 10 }, (_, i) => F.efPosition(446722049690 + i));
  const http = new FakeHttp({
    [search("&start=0")]: F.efSearch(2025, page1.slice(0, 1)),
    [search("&location=India&start=0&sort_by=timestamp")]: F.efSearch(12, page1),
    [search("&location=India&start=10&sort_by=timestamp")]: F.efSearch(12, [F.efPosition(1, "Bengaluru, KA, IN", "Bangalore, India"), F.efPosition(2, "San Diego, CA, US", "San Diego, California, United States")]),
    [`${F.EF}/position_details?position_id=1&domain=qualcomm.com`]: F.efDetail(1),
    "https://qualcomm.eightfold.ai/api/pcsx/search?domain=nowhere.com&start=0": [404, "<!DOCTYPE html><html></html>"],
    "https://busy.eightfold.ai/api/pcsx/search?domain=busy.com&start=0": [429, "Please try again later"],
  });
  const l = await ADAPTERS.eightfold.list(F.EF_SLUG, http);
  assert.equal(l?.total, 2025);
  assert.equal(l?.jobs.length, 11);
  const j = l!.jobs.at(-1)!;
  assert.equal(j.id, `eightfold:${F.EF_SLUG}:1`);
  assert.equal(j.location, "Bangalore, India");
  assert.deepEqual(j.cities, ["Bengaluru"]);
  assert.equal(j.workplace, "onsite");
  assert.equal(j.published_at, "2026-11-27T00:00:00.000Z");
  assert.equal(j.url, "https://qualcomm.eightfold.ai/careers/job/1");
  const full = await ADAPTERS.eightfold.complete!(j, http);
  assert.deepEqual(full.cities, ["Bengaluru", "Hyderabad"]);
  assert.equal(full.experience_min, 4);
  assert.match(full.description, /Write Linux kernel drivers\./);
  assert.equal(full.url, "https://careers.qualcomm.com/careers/job/1");
  assert.equal(await ADAPTERS.eightfold.get(F.EF_SLUG, "999", http), null);
  assert.equal(await ADAPTERS.eightfold.list("qualcomm.eightfold.ai/nowhere.com", http), null);
  await assert.rejects(ADAPTERS.eightfold.list("busy.eightfold.ai/busy.com", http), /HTTP 429/);
});

test("careers links for Keka, Zoho Recruit, SuccessFactors, Oracle and Eightfold", () => {
  assert.deepEqual(jobFromUrl("https://jupiter.keka.com/careers/jobdetails/148284"), { ats: "keka", slug: "jupiter", jobId: "148284" });
  assert.deepEqual(jobFromUrl("https://careers.zohocorp.com/jobs/Careers/193779000024446019/Software-Developers?source=RSS"), {
    ats: "zoho",
    slug: "careers.zohocorp.com",
    jobId: "193779000024446019",
  });
  assert.deepEqual(jobFromUrl("https://IGSSL.zohorecruit.in/jobs/Careers/137501000018513119"), { ats: "zoho", slug: "igssl.zohorecruit.in", jobId: "137501000018513119" });
  assert.deepEqual(jobFromUrl("https://careers.tatamotors.com/job/Lucknow-Senior-Manager-%28L5%29-Engineer-PAT-Module/933479401/"), {
    ats: "successfactors",
    slug: "careers.tatamotors.com",
    jobId: "933479401",
  });
  assert.deepEqual(jobFromUrl("https://eeho.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_45001/job/352764/?utm_medium=jobshare"), {
    ats: "oracle",
    slug: "eeho.fa.us2.oraclecloud.com/CX_45001",
    jobId: "352764",
  });
  assert.deepEqual(jobFromUrl("https://qualcomm.eightfold.ai/careers/job/446722049690?domain=qualcomm.com&hl=en"), {
    ats: "eightfold",
    slug: "qualcomm.eightfold.ai/qualcomm.com",
    jobId: "446722049690",
  });
  assert.equal(jobFromUrl("https://qualcomm.eightfold.ai/careers/job/446722049690"), null, "no company domain named");
  for (const id of ["oracle:eeho.fa.us2.oraclecloud.com/CX_45001:352764", "eightfold:qualcomm.eightfold.ai/qualcomm.com:1", "zoho:acme.zohorecruit.in:137501000018513119"]) {
    const ref = parseJobId(id);
    assert.equal(`${ref.ats}:${ref.slug}:${ref.jobId}`, id);
  }
});

test("successfactors: the country is the location's last two-letter part, not a state code before it", async () => {
  const { countryOf } = await import("../src/ats/successfactors.ts");
  assert.equal(countryOf("Pune Biotech, MH, IN"), "IN");
  assert.equal(countryOf("Bangalore, Karnataka, IN India, 560087"), "IN");
  assert.equal(countryOf("Indianapolis, IN, US"), "US", "Indiana is not India");
  assert.equal(countryOf("Gurugram"), null);
});
