import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { SEARCH_ROLES } from "../src/extract.ts";
import { CITY_NAMES } from "../src/india.ts";
import type { JobSummary } from "../src/search.ts";
import {
  assignCompanySlugs,
  cities,
  cityFromSlug,
  citySlug,
  companies,
  companyDirectory,
  companyFromSlug,
  homeStats,
  jobPostingJsonLd,
  landing,
  llmsTxt,
  ROLE_LABELS,
  roleFromSlug,
  roleLabel,
  roles,
  SITE_ROLES,
  sitemapEntries,
  slugify,
  type Landing,
} from "../src/site.ts";
import { Store } from "../src/store.ts";
import type { Board, Job } from "../src/types.ts";
import { job } from "./helpers.ts";

// Now is 2026-11-23: the window is jobs posted from 2026-10-24.
const NOW = "2026-11-23T00:00:00.000Z";
const T1 = new Date("2026-11-22T18:00:00.000Z");
const T2 = new Date("2026-11-22T20:00:00.000Z");
const REFRESHED = "2026-11-22T20:30:00.000Z";
const day = (d: string) => `2026-11-${d}T00:00:00.000Z`;
const pune = { location: "Pune", cities: ["Pune"] };

const zerodha: Board = { ats: "greenhouse", slug: "zerodha", name: "Zerodha" };
const swiggy: Board = { ats: "lever", slug: "swiggy", name: "Swiggy" };
// "Acme" and "ACME" share the slug "acme", so each falls back to its board.
const acme: Board = { ats: "ashby", slug: "acme", name: "Acme" };
const acmeLabs: Board = { ats: "ashby", slug: "acme-labs", name: "ACME" };

const LONG =
  "Build the order book in Go and Kafka. 2-4 years of experience. " +
  "Work with traders on latency and reliability every day. ".repeat(6) +
  "Benefits: health cover, stock options and a learning budget.";
const at = (b: Board, n: number, over: Partial<Job>) => job({ id: `${b.ats}:${b.slug}:${n}`, company: b.name, ...over });

const Z = [
  at(zerodha, 1, { title: "Backend Engineer", published_at: day("20"), description: LONG }),
  at(zerodha, 2, { title: "Senior Backend Engineer", ...pune, published_at: "2026-11-22T12:00:00.000Z", employment_type: "Full-time", description: "Design APIs in Java. 5+ years of experience." }),
  at(zerodha, 3, { title: "Backend Developer (Go)", ...pune, published_at: day("21"), description: "Golang services. 3-5 years of experience." }),
  at(zerodha, 4, { title: "Frontend Engineer", ...pune, workplace: "remote", published_at: day("19"), description: "React. 6+ years of experience." }),
  at(zerodha, 5, { title: "Data Engineer", location: "Navi Mumbai", cities: ["Navi Mumbai"], published_at: day("18"), description: "Spark pipelines." }),
  // Open, but posted before the window.
  at(zerodha, 6, { title: "Platform Backend Engineer", ...pune, published_at: "2026-10-01T00:00:00.000Z", description: "An older opening." }),
];
const closing = at(zerodha, 7, { title: "QA Engineer", ...pune, published_at: day("20"), description: "Test the apps." });

async function seeded() {
  const s = await Store.open(":memory:", { now: () => new Date(NOW) });
  await s.syncBoard(zerodha, [...Z, closing], 7, T1);
  await s.syncBoard(zerodha, Z, 6, T2);
  await s.syncBoard(
    swiggy,
    [
      at(swiggy, 1, { title: "Backend Engineer", ...pune, published_at: day("18"), description: "Node services. 1-3 years of experience." }),
      at(swiggy, 2, { title: "Recruiter", published_at: day("17"), description: "Hire engineers." }),
      at(swiggy, 3, { title: "Software Engineering Intern", published_at: day("16"), description: "Learn Java. 0-1 years of experience." }),
    ],
    3,
    T1,
  );
  await s.syncBoard(acme, [at(acme, 1, { title: "Backend Engineer", ...pune, published_at: day("15"), description: "Python APIs." })], 1, T1);
  await s.syncBoard(
    acmeLabs,
    [at(acmeLabs, 1, { title: "Contract Backend Engineer", location: "Hyderabad", cities: ["Hyderabad"], published_at: day("14"), description: "Ruby services." })],
    1,
    T1,
  );
  await s.recordRun("refresh", T1, new Date(REFRESHED), {});
  return s;
}

let s: Store;
before(async () => {
  s = await seeded();
});
after(() => s.close());

const ids = (l: Landing | null) => l!.jobs.map((j) => j.id.split(":").slice(1).join(":"));

test("slugs: lowercase, hyphenated ASCII; every city and role goes back from its slug", () => {
  assert.equal(slugify("Navi Mumbai"), "navi-mumbai");
  assert.equal(slugify("Procter & Gamble"), "procter-and-gamble");
  assert.equal(slugify("Café Coffee Day"), "cafe-coffee-day");
  assert.equal(slugify("Byju's"), "byjus");
  assert.equal(slugify("  Swiggy.com (India) "), "swiggy-com-india");
  const citySlugs = CITY_NAMES.map(citySlug);
  assert.equal(new Set(citySlugs).size, CITY_NAMES.length, "no two cities share a slug");
  for (const c of CITY_NAMES) {
    assert.match(citySlug(c), /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(cityFromSlug(citySlug(c)), c);
  }
  assert.equal(cityFromSlug("Pune"), null, "only the canonical slug: one URL per city");
  assert.equal(cityFromSlug("bangalore"), null);
  for (const r of SITE_ROLES) assert.equal(roleFromSlug(r), r);
  assert.equal(SITE_ROLES[0], "software");
  assert.equal(roleFromSlug("astronaut"), null);
});

test("role labels: one for every role search_jobs takes", () => {
  for (const r of SEARCH_ROLES) assert.ok(ROLE_LABELS[r], `no label for ${r}`);
  assert.equal(roleLabel("backend"), "Backend");
  assert.equal(roleLabel("ml-ai"), "Machine learning & AI");
  assert.equal(roleLabel("hr-recruiting"), "HR & recruiting");
  assert.equal(roleLabel("engineering-non-software"), "Engineering (non-software)");
  assert.equal(roleLabel("software"), "Software (all)");
  assert.equal(roleLabel("new-role"), "New role", "a tag without a label still reads");
});

test("company slugs: the name's, else ats-board when two names share one; each goes back from its slug", async () => {
  const dir = await companyDirectory(s);
  assert.deepEqual(
    [...dir.byName.values()].map((c) => [c.name, c.slug]).sort(),
    [
      ["ACME", "ashby-acme-labs"],
      ["Acme", "ashby-acme"],
      ["Swiggy", "swiggy"],
      ["Zerodha", "zerodha"],
    ],
  );
  for (const c of dir.byName.values()) assert.equal((await companyFromSlug(s, c.slug))?.name, c.name);
  assert.deepEqual((await companyFromSlug(s, "zerodha"))?.boards, [{ ats: "greenhouse", slug: "zerodha" }]);
  assert.equal(await companyFromSlug(s, "acme"), null, "a shared slug belongs to neither");

  const slugs = assignCompanySlugs(
    new Map([
      ["Acme", [{ ats: "ashby", slug: "acme" }]],
      ["ACME", [{ ats: "lever", slug: "acme" }]],
      // A real name whose slug is Acme's fallback: the name keeps it, the fallback is numbered.
      ["Ashby Acme", [{ ats: "workable", slug: "ashby-acme" }]],
      ["रिलायंस", [{ ats: "smartrecruiters", slug: "Reliance1" }]],
    ]),
  );
  assert.deepEqual(Object.fromEntries(slugs), { Acme: "ashby-acme-2", ACME: "lever-acme", "Ashby Acme": "ashby-acme", रिलायंस: "smartrecruiters-reliance1" });
});

test("home stats: open jobs posted in the last 30 days, companies and cities hiring, today's, last refresh", async () => {
  // Leaves out the closed QA job and the open one posted on 1 October.
  assert.deepEqual(await homeStats(s), { open: 10, companies: 4, cities: 4, postedToday: 1, lastRefresh: REFRESHED });
});

test("cities, roles and companies: counts, most first", async () => {
  assert.deepEqual(await cities(s), [
    { city: "Pune", slug: "pune", open: 5 },
    { city: "Bengaluru", slug: "bengaluru", open: 3 },
    { city: "Hyderabad", slug: "hyderabad", open: 1 },
    { city: "Navi Mumbai", slug: "navi-mumbai", open: 1 },
  ]);
  assert.equal((await cities(s, 2)).length, 2);

  const r = await roles(s);
  assert.equal(r.length, SITE_ROLES.length, "every role, those with no jobs too");
  assert.deepEqual(
    r.slice(0, 6).map((x) => [x.role, x.open]),
    [
      ["software", 8],
      ["backend", 6],
      ["data-engineering", 1],
      ["frontend", 1],
      ["hr-recruiting", 1],
      ["software-general", 1],
    ],
  );
  assert.deepEqual(r[0], { role: "software", slug: "software", label: "Software (all)", open: 8 });
  assert.equal(r.find((x) => x.role === "qa-testing")?.open, 0, "the closed QA job does not count");

  assert.deepEqual(await companies(s), [
    { name: "Zerodha", slug: "zerodha", ats: "greenhouse", open: 5 },
    { name: "Swiggy", slug: "swiggy", ats: "lever", open: 3 },
    { name: "ACME", slug: "ashby-acme-labs", ats: "ashby", open: 1 },
    { name: "Acme", slug: "ashby-acme", ats: "ashby", open: 1 },
  ]);
  assert.equal((await companies(s, 1)).length, 1);
});

test("landing for a city: its newest jobs, a specific title and description, links onward", async () => {
  const l = (await landing(s, { city: "pune" }))!;
  assert.equal(l.title, "Jobs in Pune");
  assert.equal(l.description, "5 jobs in Pune posted in the last 30 days, straight from employers' own careers pages: Zerodha, Acme and 1 more.");
  assert.equal(l.total, 5);
  assert.deepEqual(ids(l), ["zerodha:2", "zerodha:3", "zerodha:4", "swiggy:1", "acme:1"]);
  assert.deepEqual(l.related, [
    { href: "/jobs/pune/backend", label: "Backend jobs in Pune" },
    { href: "/jobs/pune/frontend", label: "Frontend jobs in Pune" },
    { href: "/jobs/bengaluru", label: "Jobs in Bengaluru" },
    { href: "/jobs/hyderabad", label: "Jobs in Hyderabad" },
    { href: "/jobs/navi-mumbai", label: "Jobs in Navi Mumbai" },
  ]);
  assert.equal(l.path, "/jobs/pune");
  assert.deepEqual(l.breadcrumbs, [
    { href: "/", label: "Home" },
    { href: "/jobs/pune", label: "Jobs in Pune" },
  ]);
  assert.deepEqual(l.companySlugs, { Zerodha: "zerodha", Swiggy: "swiggy", Acme: "ashby-acme" });
  assert.equal(l.indexable, true);
});

test("landing for a role: its own jobs only, not the near roles search_jobs adds as partial matches", async () => {
  assert.ok((await s.search({ role: "backend" })).jobs.some((j) => j.id === "greenhouse:zerodha:5" && j.match === "partial"));
  const l = (await landing(s, { role: "backend" }))!;
  assert.equal(l.title, "Backend jobs in India");
  assert.equal(l.description, "6 backend jobs in India posted in the last 30 days, straight from employers' own careers pages: Zerodha, ACME and 2 more.");
  assert.deepEqual(ids(l), ["zerodha:2", "zerodha:3", "zerodha:1", "swiggy:1", "acme:1", "acme-labs:1"], "newest first; the data engineer left out");
  assert.deepEqual(l.related, [
    { href: "/jobs/pune/backend", label: "Backend jobs in Pune" },
    { href: "/jobs/bengaluru/backend", label: "Backend jobs in Bengaluru" },
    { href: "/jobs/hyderabad/backend", label: "Backend jobs in Hyderabad" },
    { href: "/roles/software", label: "Software jobs in India" },
    { href: "/roles/data-engineering", label: "Data engineering jobs in India" },
    { href: "/roles/software-general", label: "General software engineering jobs in India" },
  ]);
  assert.equal(l.path, "/roles/backend");

  const all = (await landing(s, { role: "software" }))!;
  assert.equal(all.title, "Software jobs in India");
  assert.equal(all.total, 8);
  const hr = (await landing(s, { role: "hr-recruiting" }))!;
  assert.equal(hr.title, "HR & recruiting jobs in India");
  assert.equal(hr.description, "1 HR & recruiting job in India posted in the last 30 days, straight from Swiggy's own careers page.");
});

test("landing for a city and a role", async () => {
  const l = (await landing(s, { city: "pune", role: "backend" }))!;
  assert.equal(l.title, "Backend jobs in Pune");
  assert.equal(l.description, "4 backend jobs in Pune posted in the last 30 days, straight from employers' own careers pages: Zerodha, Acme and 1 more.");
  assert.deepEqual(ids(l), ["zerodha:2", "zerodha:3", "swiggy:1", "acme:1"]);
  assert.deepEqual(l.related, [
    { href: "/jobs/pune", label: "Jobs in Pune" },
    { href: "/roles/backend", label: "Backend jobs in India" },
    { href: "/jobs/bengaluru/backend", label: "Backend jobs in Bengaluru" },
    { href: "/jobs/hyderabad/backend", label: "Backend jobs in Hyderabad" },
    { href: "/jobs/pune/frontend", label: "Frontend jobs in Pune" },
  ]);
  assert.equal(l.path, "/jobs/pune/backend");
  assert.deepEqual(
    l.breadcrumbs.map((b) => b.href),
    ["/", "/jobs/pune", "/jobs/pune/backend"],
  );
  assert.equal(l.indexable, true);
  const thin = (await landing(s, { city: "bengaluru", role: "backend" }))!;
  assert.equal(thin.total, 1);
  assert.equal(thin.indexable, false, "under 3 jobs: not in the sitemap");
});

test("landing for a company: that company's jobs only, though search_jobs matches part of a name", async () => {
  const z = (await landing(s, { company: "zerodha" }))!;
  assert.equal(z.title, "Zerodha jobs in India");
  assert.equal(z.description, "5 jobs at Zerodha posted in the last 30 days, in Pune, Bengaluru and 1 more city, straight from Zerodha's own careers page.");
  assert.deepEqual(ids(z), ["zerodha:2", "zerodha:3", "zerodha:1", "zerodha:4", "zerodha:5"]);
  assert.deepEqual(
    z.related.map((r) => r.href),
    ["/jobs/pune", "/jobs/bengaluru", "/jobs/navi-mumbai"],
  );
  assert.equal(z.path, "/companies/zerodha");

  assert.equal((await s.search({ company: "Acme", ats: "ashby" })).total, 2, "search_jobs finds ACME's job too");
  const a = (await landing(s, { company: "ashby-acme" }))!;
  assert.equal(a.total, 1);
  assert.deepEqual(ids(a), ["acme:1"], "not ACME's job");
  assert.equal(a.description, "1 job at Acme posted in the last 30 days, in Pune, straight from Acme's own careers page.");

  const inPune = (await landing(s, { company: "zerodha", city: "pune" }))!;
  assert.equal(inPune.title, "Zerodha jobs in Pune");
  assert.equal(inPune.total, 3);
});

test("landing with nothing: the newest jobs overall", async () => {
  const l = (await landing(s, {}))!;
  assert.equal(l.title, "Latest jobs in India");
  assert.equal(l.total, 10);
  assert.equal(l.description, "10 jobs in India posted in the last 30 days, straight from employers' own careers pages: Zerodha, Swiggy and 2 more.");
  assert.equal(ids(l)[0], "zerodha:2");
  assert.equal(l.jobs.length, 10);
  assert.equal(l.path, "/");
  assert.deepEqual(
    l.related.map((r) => r.href),
    ["/jobs/pune", "/jobs/bengaluru", "/jobs/hyderabad", "/jobs/navi-mumbai", "/roles/backend", "/roles/data-engineering", "/roles/frontend", "/roles/hr-recruiting", "/roles/software-general"],
  );
});

test("landing: null for an unknown slug or when nothing matches", async () => {
  assert.equal(await landing(s, { city: "atlantis" }), null);
  assert.equal(await landing(s, { city: "Pune" }), null, "not the canonical slug");
  assert.equal(await landing(s, { role: "astronaut" }), null);
  assert.equal(await landing(s, { company: "nobody" }), null);
  assert.equal(await landing(s, { city: "agra" }), null, "a known city with no jobs");
  assert.equal(await landing(s, { city: "pune", role: "hr-recruiting" }), null);
  assert.equal(await landing(s, { role: "qa-testing" }), null, "its only job closed");
});

test("sitemap: fixed pages, cities, roles and companies with jobs, city × role pages from 3", async () => {
  const entries = await sitemapEntries(s);
  assert.deepEqual(
    entries.map((e) => e.path),
    [
      "/",
      "/connect",
      "/how-it-works",
      "/status",
      "/jobs/pune",
      "/jobs/bengaluru",
      "/jobs/hyderabad",
      "/jobs/navi-mumbai",
      "/jobs/pune/software",
      "/jobs/pune/backend",
      "/roles/software",
      "/roles/backend",
      "/roles/data-engineering",
      "/roles/frontend",
      "/roles/hr-recruiting",
      "/roles/software-general",
      "/companies/zerodha",
      "/companies/swiggy",
      "/companies/ashby-acme-labs",
      "/companies/ashby-acme",
    ],
    "no /jobs/bengaluru/software: 2 jobs",
  );
  const lastModified = Object.fromEntries(entries.map((e) => [e.path, e.lastModified]));
  assert.equal(lastModified["/"], "2026-11-22T12:00:00.000Z", "the newest posting");
  assert.equal(lastModified["/status"], REFRESHED, "no postings: the last refresh");
  assert.equal(lastModified["/jobs/hyderabad"], day("14"));
  assert.equal(lastModified["/companies/swiggy"], day("18"));
  assert.equal(lastModified["/roles/backend"], "2026-11-22T12:00:00.000Z");
});

test("JobPosting: the preview, never the full description; employment type, remote, experience, places", async () => {
  const one = (await landing(s, { company: "zerodha" }))!.jobs;
  const byId = (id: number) => jobPostingJsonLd(one.find((j) => j.id === `greenhouse:zerodha:${id}`)!) as Record<string, any>;

  const z1 = byId(1);
  assert.equal(z1["@type"], "JobPosting");
  assert.equal(z1.title, "Backend Engineer");
  assert.match(z1.description, /^Build the order book in Go and Kafka\. .*… Full description on the employer's site\.$/);
  assert.ok(!JSON.stringify(z1).includes("learning budget"), "the end of the description stays on the employer's site");
  assert.equal(z1.datePosted, day("20"));
  assert.deepEqual(z1.hiringOrganization, { "@type": "Organization", name: "Zerodha" });
  assert.deepEqual(z1.jobLocation, { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Bengaluru", addressCountry: "IN" } });
  assert.deepEqual(z1.experienceRequirements, { "@type": "OccupationalExperienceRequirements", monthsOfExperience: 24 });
  assert.equal(z1.url, "https://example.com/greenhouse:zerodha:1");
  assert.equal(z1.directApply, false);
  assert.deepEqual(z1.identifier, { "@type": "PropertyValue", name: "Zerodha", value: "greenhouse:zerodha:1" });
  assert.equal(z1.employmentType, undefined, "unknown: left out");
  assert.equal(z1.jobLocationType, undefined);

  assert.equal(byId(2).employmentType, "FULL_TIME");
  const remote = byId(4);
  assert.equal(remote.jobLocationType, "TELECOMMUTE");
  assert.deepEqual(remote.applicantLocationRequirements, { "@type": "Country", name: "India" });
  assert.equal(remote.jobLocation.address.addressLocality, "Pune");
  assert.equal(byId(5).experienceRequirements, undefined, "no years stated");

  const swiggyJobs = (await landing(s, { company: "swiggy" }))!.jobs;
  const intern = jobPostingJsonLd(swiggyJobs.find((j) => j.title.includes("Intern"))!) as Record<string, any>;
  assert.equal(intern.employmentType, "INTERN");
  assert.equal(intern.experienceRequirements.monthsOfExperience, 0);
  const contract = jobPostingJsonLd((await landing(s, { company: "ashby-acme-labs" }))!.jobs[0]!) as Record<string, any>;
  assert.equal(contract.employmentType, "CONTRACTOR");

  const base: JobSummary = {
    id: "lever:x:1",
    title: "Site Reliability Engineer",
    company: "X",
    location: "Pune; Chennai",
    cities: ["Pune", "Chennai"],
    workplace: "hybrid",
    employment_type: "part-time",
    level: null,
    experience: null,
    roles: [],
    salary: null,
    published_at: null,
    first_seen: day("20"),
    closed_at: null,
    url: "https://jobs.lever.co/x/1",
    apply_url: "https://jobs.lever.co/x/1/apply",
    snippet: "",
    walk_in: null,
  };
  const several = jobPostingJsonLd(base) as Record<string, any>;
  assert.deepEqual(
    several.jobLocation.map((p: any) => p.address.addressLocality),
    ["Pune", "Chennai"],
  );
  assert.equal(several.employmentType, "PART_TIME");
  assert.equal(several.datePosted, day("20"), "no posting date: when first seen");
  assert.equal(several.description, "Full description on the employer's site.");
  const noCity = jobPostingJsonLd({ ...base, cities: [], employment_type: "seasonal" }) as Record<string, any>;
  assert.deepEqual(noCity.jobLocation.address, { "@type": "PostalAddress", addressCountry: "IN" }, "in India, city unknown");
  assert.equal(noCity.employmentType, undefined);
  const anywhere = jobPostingJsonLd({ ...base, cities: [], workplace: "remote" }) as Record<string, any>;
  assert.equal(anywhere.jobLocation, undefined);
  assert.equal(anywhere.jobLocationType, "TELECOMMUTE");
});

test("llms.txt: the site, the MCP endpoint, tools, freshness, limits and links", async () => {
  const saved = process.env.SITE_URL;
  try {
    delete process.env.SITE_URL;
    const stats = await homeStats(s);
    const txt = llmsTxt(stats);
    assert.match(txt, /^# OpenRoles India\n\n> \S/);
    assert.ok(txt.includes("Endpoint: https://openroles-india.vercel.app/mcp"));
    assert.ok(txt.includes("Streamable HTTP. No API key"));
    assert.ok(txt.includes("Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Personio, Teamtailor, Keka, Zoho Recruit, SuccessFactors, Oracle Recruiting Cloud and Eightfold"));
    assert.ok(txt.includes("10 tool calls a minute and 400 a day per caller"));
    assert.ok(txt.includes("every 2 hours"));
    assert.ok(txt.includes(`Last refresh: ${REFRESHED}`));
    assert.ok(txt.includes("10 open jobs posted in the last 30 days, at 4 companies in 4 cities; 1 posted in the last 24 hours"));
    for (const tool of ["search_jobs", "get_job", "list_companies", "find_company", "new_jobs_since", "index_status"]) assert.ok(txt.includes(`- ${tool}: `), tool);
    assert.ok(!txt.includes("get_application_form"), "not a public tool");

    process.env.SITE_URL = "https://example.org/";
    const own = llmsTxt({ ...stats, lastRefresh: null }, { perMinute: 5, perDay: 100 });
    assert.ok(own.includes("Endpoint: https://example.org/mcp"));
    for (const page of ["connect", "how-it-works", "status", "sitemap.xml"]) assert.ok(own.includes(`(https://example.org/${page})`), page);
    assert.ok(own.includes("5 tool calls a minute and 100 a day"));
    assert.ok(own.includes("Last refresh: none recorded yet."));
    assert.ok(llmsTxt({ open: 1, companies: 1, cities: 1, postedToday: 0, lastRefresh: null }).includes("1 open job posted in the last 30 days, at 1 company in 1 city;"));
  } finally {
    if (saved === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = saved;
  }
});
