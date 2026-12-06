# openroles-india-mcp: plan, decisions and open questions

The running plan for the `openroles-india-mcp` server. Every question asked about it goes here:
answered ones move to **Decisions**, unanswered ones stay in **Open questions**.

- Started 2026-11-23 as `india-careers-mcp`; renamed `openroles-india-mcp` and published as a new
  public repo on 2026-12-02. This plan moved into the repo the same day. Paths written `work\…`
  below are the prototype's scripts and data, built outside the repo before the move and not kept in it.

## What it is today

An MCP server that lists jobs from employers' own job boards, read through the public job feeds of
six recruiting systems: Greenhouse, Lever (US and EU), Ashby, SmartRecruiters, Workable, Recruitee.
It does not read job portals (Naukri, LinkedIn, Indeed, Apna, Instahyre, foundit, Cutshort): their
terms forbid reading them by program.

1. **Company list:** `data/companies.json`, 958 employers since round 1 (below): 96 found first by
   trying seed names on each system, the rest from boards named in the Common Crawl web archive.
2. **Refresh:** reads every board, keeps India jobs, stores them in Postgres (Supabase; PGlite for
   tests and local runs). It started on SQLite (`data/index.db`, 41 MB): see Decisions.
3. **Tools:** `search_jobs`, `get_job`, `get_application_form`, `new_jobs_since`, `find_company`,
   `list_companies`, `index_status`. Answered from the index; only `get_job`'s `check_live`,
   `get_application_form` and `find_company`'s live lookup reach the employer's site, and only on the
   maintainer's own server. The public endpoint has the other six tools, index only
   (`docs/PUBLIC-SITE.md`).

Index built 2026-12-02: 2,798 open India jobs, 95 of 96 boards read (`ashby/cursor` not found), 236 s.
Bengaluru 1,631 jobs. The same 96 boards hold 23,407 jobs worldwide.

## Decisions

| Date | Decision |
|---|---|
| 2026-11-23 | Build it as its own project in a new private repo. |
| 2026-12-02 | Code lives in the repo, never in a temporary folder (half of the first build was lost in one). |
| 2026-12-02 | Direction: make the repo public and run the server free, as a hobby project (Vercel or similar). Charging is paused. |
| 2026-12-02 | The hosted version uses a persistent hosted database (Postgres, MongoDB or similar), not SQLite. |
| 2026-12-02 | Keep all jobs, tech and non-tech, but **India only for now**. (Earlier the same day the plan was to keep jobs outside India too; that is postponed, not dropped.) |
| 2026-12-02 | Work in this order: (1) getting and storing data, (2) search quality, (3) preview text and hosting. |
| 2026-12-02 | Database: **Postgres on Supabase**. |
| 2026-12-02 | Grow the company list in rounds, adding more each round. Round 1 aims for up to 500 companies with jobs in India (fewer is fine). Results per round are under "Company list rounds". |
| 2026-12-02 | Upstash Redis is a learning goal: optional, added only where it does a real job (see Tasks, "Optional: Upstash Redis"). Not required for the project. |
| 2026-12-02 | Keep only jobs posted in the last 30 days, downloaded every 7 days, for now (about 4,800 of the 15,196 open India jobs in round 1). *Changed the same day, next row.* |
| 2026-12-02 | Keep jobs posted in the last **90 days** in the database (9,540 in round 1; about 40 MB with design C, 90 MB with A); search shows the last 30 days by default and older ones only when asked. Expect the 30-day window to hold 4,000–6,000 jobs from today's companies. |
| 2026-12-02 | Storage designs A, B and C all fit. Company boilerplate ("About us", benefits) stays out of the search index whatever the design: a search for Java must not return every Bosch job because Bosch's blurb mentions Java. |
| 2026-12-02 | Round 1's 958 companies are enough for now; next task is search quality. |
| 2026-12-02 | Partly relevant results are never dropped. Each result is labelled a **strong** or **partial** match, with why (title, the posting's requirements, experience fit), and the reply says how many are strong, so Claude can say "these 3 match closely, these 7 are related". |
| 2026-12-02 | Sort options: relevance (default when there is search text), newest, location, salary. |
| 2026-12-02 | Level is judged from both the title and the stated experience. Internships are not shown for searches by experienced people, unless the posting invites experienced applicants. |
| 2026-12-02 | Extraction starts with rules only (board fields, rules, word lists); no AI model for now. |
| 2026-12-02 | One database system everywhere: Postgres. The local PostgreSQL 17 already installed on this PC (service `postgresql-x64-17`) while building, Supabase in production. No SQLite. |
| 2026-12-02 | The repo's code gets its own local database, `india_careers_v2`, filled by `npm run refresh`. The prototype's `india_careers` stays until the new one works, then is deleted (question 38). |
| 2026-12-02 | Without `DATABASE_URL`, tests and local runs use PGlite (Postgres inside Node); the hosted mode (`--http`) refuses to start without `DATABASE_URL` (question 36). |
| 2026-12-02 | The eval's frozen jobs (`data/eval/jobs.json.gz`) stay on this PC only for now: not in the repo, no copy elsewhere (question 37). |
| 2026-12-02 | A skill name not on the skills list is looked for as words in the posting, with a note in the reply (question 39). |
| 2026-12-02 | Before going public: MIT licence; commits authored with the GitHub noreply address; private seed names and the private notes stay out of the repo, in git-ignored files (questions 13–15). |
| 2026-12-02 | Name: `openroles-india-mcp` (question 17). It is published as a new public repo with a fresh history; the old repo stays private as the archive of the earlier history. |
| 2026-12-02 | Refresh listings every few hours once testing is done (the GitHub refresh runs every 6 hours); back to back while testing (question 24). *Changed the same day, next row.* |
| 2026-12-02 | Refresh every **2 hours**, so the public server needs no live lookups: it answers from the index only. Rate limits per caller in **Upstash Redis** (questions 16, 18). |
| 2026-12-02 | Public limits per caller: **10 tool calls a minute, 400 a day** (enough for one person's daily job search). Only tool calls count; connection set-up messages get a separate loose limit against floods. All limits live in the `settings` table, changeable without a redeploy. |
| 2026-12-02 | Two servers: the public one on Vercel (read-only database login, public tools only, nothing that writes or fetches live) and the maintainer's own, run locally with every tool. Admin from the maintainer's PC (a CLI and Supabase), no admin page on the site. |
| 2026-12-02 | The website offers one search in three views, so people can search however they like: a railway departure board, a newspaper "Situations Vacant" gazette, and a living map of India. |
| 2026-12-02 | A refresh writes only jobs that changed, judged by a fingerprint of what each row is built from, not by the dates boards send (question 41). |
| 2026-12-02 | Guardrails before Supabase: a local leak check on every commit, `main` protected, Dependabot security updates, a board that suddenly lists nothing is not believed the first time, size limits on tool input, the repo's address in the user agent. Supabase and hosting guardrails follow with those steps (Tasks, "Guardrails"). |
| 2026-12-02 | Storage: design A (stored search columns) plus the full description for now; measured after the first refresh, trimmed to design B or C if it nears Supabase's free 500 MB (question 40). |
| 2026-12-05 | Releases: v0.1.1 better MCP answers (several cities or all India in one call, strong matches by required skills, `min_experience_years`, `get_job` with up to 10 ids, a deleted board's jobs close); v0.1.2 Personio and Teamtailor, the walk-in label, one rate limit per shared system; v0.2.0 any search as an RSS feed. |
| 2026-12-05 | **Workday is not a source.** Its Cloudflare front answers our client with HTTP 429 even at a polite pace with an honest user agent; getting past it would be evading bot protection. The adapter is parked on the `workday-adapter` branch until Workday allows automated reads. |
| 2026-12-05 | SuccessFactors and other custom career sites are reached, if at all, through one general reader of the schema.org `JobPosting` data sites publish for search engines (next section), not one adapter each. |
| 2026-12-06 | **The index keeps 30 days, not 90**, to make room on the free 500 MB database for the new sources (about 7,000 more jobs, Wipro's 5,000 among them); searches already covered 30 days by default, and the eval holds. SuccessFactors feeds (up to 49 MB) are read once a day, not every 2 hours. |
| 2026-12-06 | New readers: Keka, Zoho Recruit, SuccessFactors, Oracle Recruiting Cloud, Eightfold. Not read: Darwinbox and Workday (blocked by Cloudflare), TurboHire (robots.txt allows only Googlebot), PeopleStrong (its own site's robots.txt disallows the `/api/` path its customers' portals serve jobs from; the maintainer chose to honour it). |
| 2026-12-06 | The career-site reader is v1.0.0, with the targets and gates in "Career-site reader" below; each gate is passed on measured numbers before the next step. |
## Next, after data and search (proposed 2026-12-02)

1. **Move the work into the repo**: Postgres
   replaces SQLite in `src/store.ts`; the rules and search from `work\` go into `src/`; the MCP tools
   gain the new filters (role, skills, level, employment type), strong / partial with why, and
   "similar jobs in other cities"; `get_job` shows the job's own text and the company text apart;
   the test set becomes `npm run eval`, so every later change is scored the same way.
   **Done 2026-12-02**, including the first refresh into a Postgres server (Supabase). See "Moved
   into the repo" and "First load into Supabase" under Tasks.
2. **Keep the data fresh:** a scheduled refresh (listings daily, company list weekly), 90 days kept,
   repeats folded, into Postgres; run by a scheduled GitHub Action.
3. **Preview text** (task 3): the start of the role and requirements, not the company's "About us".
4. **Hosting** (task 4): a Supabase project, the MCP endpoint as a Vercel function, an Upstash rate
   limit; before going public, questions 13–15 (licence, your email in the commit, the seed list).
5. **In between, as rounds:** company profiles for the company-type filter (questions 9–12); more
   companies (older archives, careers-page detector, Workday and Indian systems), which is what the
   remaining weak searches need; the extraction test set (question 33); your review of q03–q30
   (question 26).

## Career-site reader (v1.0.0, planned 2026-12-06)

Employers whose systems have no public feed often publish their jobs on their own sites as
schema.org `JobPosting` data (search engines need it). One general reader covers them all.

**How it reads, so it scales on free plans**
- Sites found from Web Data Commons' `JobPosting` subset of Common Crawl (hosts publishing job
  postings), never from private lists. A site is admitted only if robots.txt allows it, it has a
  sitemap of job pages, its pages carry `JobPosting` with a location in India, and the hiring
  organisation is the site's owner (no agencies).
- Per pass only the sitemap is read, as a conditional request; a job page is read once, when its URL
  is new or its `lastmod` moves. A job closes when its URL leaves the sitemap, answers 404/410, or
  passes `validThrough`. A table of URL hashes remembers pages outside India or too old, read once.
- Sites are tiered by how often they change: every 6 hours, daily or weekly.
- One request a second per site (slower if robots.txt asks), an honest user agent, at most 50 new
  pages per site per pass; a site that refuses (429, 403, a challenge) is backed off and dropped,
  never worked around. Sites whose jobs exist only in JavaScript are left out.
- Its own GitHub Actions workflow (`sites`), split into shards, every 6 hours, apart from the
  2-hour ATS refresh. Redis only for the lock; Vercel not involved.
- Space guard: jobs from sites get a budget of 150 MB; no new site is admitted while the database
  is above 420 MB; their window drops to 30 days if needed. A job also on an ATS board keeps the
  ATS copy.

**Built (2026-12-06, branch `sites-reader`; not run against any real site yet)**
- `site` as a source (`src/ats/site.ts`): a board is a site's host, a job id `site:<host>:<path and
  query>`; `get_job` reads one page live on the maintainer's server. Kept out of discovery and
  `data/companies.json`; source lists name it only once a site's jobs are in the index.
- JSON-LD reading (`src/sites/jsonld.ts`): `JobPosting` alone, in lists, in `@graph` or nested;
  locations as Place / PostalAddress with the country as a code, a name or an object (a country
  other than India settles it), remote work open to India, salary, months of experience,
  `validThrough`, the canonical link; broken blocks skipped.
- One pass (`npm run sites`, `src/sites/refresh.ts`, workflow `sites` every 6 hours as a fallback
  schedule): sitemaps by conditional request (indexes followed, 20 files a site, gzip unpacked);
  a URL table (`site_urls`) so a page is read once, again only when its `lastmod` moves, and pages
  outside India, without `JobPosting`, expired, gone or disallowed by robots.txt are not read again
  for 180 days; robots.txt obeyed (its own group, longest rule, crawl delay as fewer pages); 50
  pages a site a pass, one request a second per site, 20 sites at a time; the site's jobs through
  `syncBoard` like an ATS board; refusals (403, 429, a challenge) counted, never worked around,
  3 in a row and the site is dropped and its jobs closed; space guard at 420 MB (no pages read,
  sitemaps still close jobs); a run of kind "sites" with sites read, skipped, refused, sitemaps
  unchanged, pages read and waiting, jobs added and closed, MB and seconds; lock `lock:sites`, and
  `index:version` bumped when done.
- Not built yet: finding and admitting sites (`data/sites.json` is empty), tiers by how often a
  site changes, shards, the 150 MB budget for site jobs and the 30-day window, preferring the ATS
  copy of a job found on both, and a closed job's 404 noticed without its `lastmod` moving.

**Initial target (pilot)**: 100 candidate sites, run by hand, then twice a day for a week.

| Measure | Target |
|---|---|
| Sites that qualify | at least 40 of 100 |
| Open India jobs from them | at least 1,000 |
| Database added | at most 25 MB |
| One full pass | at most 20 minutes |
| Requests per site per pass after the first | at most 5 on average (sitemap and new pages) |
| Accuracy (title, employer, city, posting date) on 50 jobs checked by hand | at least 95% |
| Agencies or job boards admitted | none |
| Sites that refused us and were kept | none |
| `npm run eval` | holds at 219.5/300 or rises |

**Full target (v1.0.0)**

| Measure | Target |
|---|---|
| Qualifying employer sites | 1,000 |
| Open India jobs from them | 7,000 |
| Their share of the database | at most 150 MB; the whole database under 420 MB |
| A full pass, all shards | at most 60 minutes |
| New job pages read a day | at most 3,000 |
| A job closed after it leaves its sitemap | within 1 day |
| Accuracy on 100 jobs checked by hand | at least 95% |
| Sites that refused us and were kept | none |

**Pilot result (2026-12-06): target missed.** Candidates were 2,965 Indian companies with a
website from Wikidata (Web Data Commons' server refused connections all day). Checked them all:

| Class | Sites |
|---|---|
| Qualifies (job sitemap, JobPosting JSON-LD, an India job, the employer's own site) | 28 |
| On a known hiring system | 113 (Darwinbox 32, Keka 14, Workday 12, PeopleStrong 10, Oracle 9, SuccessFactors 8, Zoho Recruit 8, TurboHire 7, others 13) |
| No sitemap of job pages | 2,025 |
| Refused us (403, bot challenge, 429) | 288 |
| Unreachable | 440 |
| JSON-LD without an India job, microdata only, JS only, other | 71 |

- 28 of 100 against a target of 40, and the 28 are mostly global employers' job sites (Citi,
  Amgen, L'Oréal, Boeing, Sanofi, Novartis, Roche, P&G) plus Cadila Pharmaceuticals and small Indian
  firms: about 24,000 job URLs, of which roughly 1,500 to 4,200 in India.
- The largest Indian firms mostly refuse automated readers outright (TCS, Infosys, Swiggy, Zoho,
  Dr. Reddy's) or publish no job sitemap.
- What does reach Indian employers is their hiring systems' public feeds: SuccessFactors (Wipro,
  Mahindra, Hero MotoCorp, Lupin, Vodafone Idea…), Keka, Zoho Recruit, Oracle, Eightfold. Those
  readers were built the same day; Darwinbox, Workday, TurboHire and PeopleStrong are not read.
- Decision: the reader stays (cheap, and it covers multinationals' sites), with the 28 sites as its
  first list once space allows; the gates below are not pursued until a better list of sites
  (Web Data Commons' JobPosting hosts) can be had.

**Gates**: 100 → 300 → 600 → 1,000 sites. Each step only if MB per 1,000 jobs, pass time,
requests per site and accuracy hold at the step before; otherwise stop and fix, or stay at that size.
Each refresh records a "sites" section (read, skipped, refused, added, MB) for the weekly review.

## Company list rounds

Each round adds companies. Its scripts and output are in `work\` next to this file; nothing is
written to the repo until the list is copied in.

### Round 1 (2026-12-02): Common Crawl harvest

| Step | What | Result | Time |
|---|---|---|---|
| Harvest | Board names from the two latest Common Crawl archives (`CC-MAIN-2026-47`, `-43`), `work\harvest.mjs` | 14,671 boards: Greenhouse 5,622 · Workable 4,743 · Ashby 1,735 · SmartRecruiters 1,263 · Recruitee 965 · Lever 343 | about 25 min |
| Check | Each new board read for a job in India published in the last year, with the repo's own readers, `work\check.mts` | 867 new boards with India jobs (Greenhouse 381 · Workable 182 · SmartRecruiters 125 · Ashby 113 · Lever 40 · Recruitee 26) | 62 min |
| Clean | Aggregators and repeated boards taken out, `work\clean.mjs` → `work\exclude.json` | Weekday AI, Jobs for Humanity, Next Job Abroad; 2 TransPerfect boards repeating the third | |
| Load | Full refresh of the 958-company list into `work\index.db` | **15,196 open India jobs from 954 companies** (2 boards failed: one rate-limited, one gone) | 30 min |

Before this round: 96 companies, 2,798 jobs. What the new index holds:
- Posted in the last 7 days: 1,709; last 30 days: 4,836.
- Tech titles (engineer, developer, software, data…): about 6,000.
- Cities: Bengaluru 5,186 · Pune 1,255 · Mumbai 1,115 · Hyderabad 898 · Gurugram 896 · Delhi 796 ·
  Chennai 626 · India with no city named 2,158.
- Spread: the top 100 companies hold 61% of the jobs, the top 300 hold 83%, the top 500 hold 93%;
  283 companies have 1 or 2 India jobs.
- Size: 71 MB of descriptions, a 214 MB SQLite file with its search index.
- Searches that failed before now return more (data analyst in Pune: 0 → 8; remote React: 9 → 170),
  but ranking is unchanged: senior and QA roles still lead (Tasks, section 2).

To use it, copy `work\companies.json` over `data/companies.json` and add the five
entries of `work\exclude.json` to `exclude` in `data\seed.json`.

### Ideas for the next rounds
- **Older archives:** this round read 2 Common Crawl archives; older ones name more boards.
  `check.mts` skips boards already checked (`work\checked.json`), so a rerun checks only new ones.
- **Workable misses:** 2,950 of 4,741 Workable names found no board. Check whether name casing or
  another link form explains it before writing them off.
- **Indian companies directly:** run the careers-page detector on lists of Indian companies
  (Wikidata, startup lists). Finds the systems Razorpay, Zomato and Flipkart use.
- **New systems:** Workday, Personio, Teamtailor, Keka, Darwinbox (Tasks, section 1).
- **Move the scripts into the repo** (`src/cli/`) so a round runs there.

## Open questions

Recommendations are mine; nothing here is decided until you answer.

### Storage
1. ~~Postgres or MongoDB?~~ Answered 2026-12-02: Postgres.
2. ~~Supabase or Neon?~~ Answered 2026-12-02: Supabase.
3. **Where does the company list live?** Recommended: in the database, with a weekly export to the
   repo as backup and so edits stay reviewable. Alternative: a JSON file in the repo, loaded into
   the database.
4. **Start on the free plan and upgrade when it passes about 70%?** Measured in Postgres after
   round 1 (Tasks, "Storage design"): the 30-day window takes 20–49 MB depending on the design, all
   15,196 open jobs 147 MB at most. The free 500 MB is enough for a long time. Supabase's paid plan
   is about $25/month for 8 GB.
5. **Closed jobs:** keep title, company and dates forever (history and trends), and drop their
   descriptions after about 60 days?
6. ~~How often to refresh?~~ Answered 2026-12-02: every 7 days, for now. See question 24.

### Sources
7. **Order for growing sources:** (a) harvest board names from the Common Crawl web archive for the
   six supported systems, (b) careers-page detector on company websites, (c) readers for the 2–3
   systems the detector finds most, (d) general reader for custom careers sites?
8. **Any Indian companies you want covered first?** Razorpay, Zomato and Flipkart are missing today.

### Company profiles
9. **Are these the right company types?** Indian startup · established Indian company · foreign
   company's India office · IT services / consultancy, plus industry tags (fintech, e-commerce,
   SaaS, AI, gaming, crypto, automotive…).
10. **What counts as a startup?** For example founded in the last 10 years and not listed.
11. **Indian-founded companies with US headquarters** (Freshworks, Druva, Zenoti): Indian company or
    foreign company's India office?
12. **Profile the current 96 companies first**, for your review, before adding more names?

### Going public and hosting
13. ~~Licence?~~ Answered 2026-12-02: MIT.
14. ~~The author's email in commits?~~ Answered 2026-12-02: commits use the GitHub noreply address.
15. ~~Publish the seed names?~~ Answered 2026-12-02: no; private seed names and boards stay in a
    git-ignored `data/seed.local.json`, which `npm run discover` merges in when present.
16. ~~Protecting a free public endpoint?~~ Answered 2026-12-02: both. A per-caller rate limit, and
    no live lookups on the public server at all: it answers from the index only, which the refresh
    keeps fresh every 2 hours.
18. ~~First use of Upstash Redis?~~ Answered 2026-12-02: Upstash Redis it is, for the rate limit;
    the cache of answers and the usage counts follow in the same build (Tasks, "Public request flow").

### Company list (from round 1)
19. **Start with all 958 companies?** Recommended: yes. They are found and load in 30 minutes; the
    283 companies with 1–2 India jobs cost almost nothing and widen the employer choice.
20. **Recruitment and staffing firms:** Eram Talent (111 jobs), Two95 International (109), Hudson
    Manpower (56), Talentgrator (1), Paired (1). Their jobs are real but the hiring company is often
    unnamed. Kept for now: keep, exclude, or keep and tag them "staffing" in the company profile?
21. **153 companies are named after their board's web address** (Lever and Ashby give no company
    name), e.g. "Brillio 2". Fix those names in the profile pass (question 12)?

### Freshness
22. ~~Hide old but still-open jobs by default?~~ Answered 2026-12-02: keep only the last 30 days.
23. ~~Storage design C or B?~~ Answered 2026-12-02: all three fit; boilerplate stays out of search.
24. ~~Refresh listings daily and companies weekly?~~ Answered 2026-12-02: listings every few hours
    once testing is done (refreshes may run back to back while testing); set to every 6 hours in
    the GitHub refresh. The company list (new and dead boards) is not on a schedule yet.
25. ~~Keep 90 days in the database and show 30 by default?~~ Answered 2026-12-02: yes.

### Search
26. **Review the test set** in `work\review-baseline.md` (each search, what counts as on target,
    its results with Claude's verdict, close calls marked ⚠️, each job linked). **Done: q01, q02.
    Left: q03–q30, when you have time.** Check: are these searches people make; is each "on target
    means" right; do you agree with the ⚠️ verdicts.
    The ⚠️ ones come down to five rules: does full-stack count for a backend search; does a
    "Senior" title count when its stated minimum fits the limit; does a remote job count for a
    city search; does a job with no stated experience count for a fresher search; is customer
    success the same as support.
29. **A general method for every field we extract**, not just experience: skills a job asks for,
    job titles that each company words differently, seniority, role. Next topic.
30. ~~What does "sort by location" mean?~~ Answered 2026-12-02: jobs in the chosen city first; when
    only a few match there, add "similar positions are available in Pune (4), Hyderabad (3)",
    matched on the job profile, not the city.
31. ~~Salary?~~ Answered 2026-12-02: keep it when the board gives one (74 of 9,522 jobs, 0.8%); no
    salary filter, sort or extraction from text for now.
32. ~~AI model for extraction?~~ Answered 2026-12-02: rules only to start. A local or API model
    can be added later for a field that falls short on the test set.
33. **Extraction test set:** about 100 varied jobs with every field filled in by hand (Claude
    drafts, you spot-check), to measure each method per field before choosing. Recommended: yes,
    before any model is run on all jobs.
34. ~~How were the judges' verdicts saved?~~ Answered 2026-12-02: given in input order and matched to
    job ids by `work\import-judge.mjs`; future judging happens in this repo.
35. ~~Local Postgres access?~~ Answered 2026-12-02: the maintainer sets `DATABASE_URL`, in the
    git-ignored `.env` of the repo (the maintainer's choice; the code reads it, the tests never do). Database
    `india_careers` created on the local PostgreSQL 17.
27. **When to rewrite the ranking?** Search code has two parts. The first reads each job and works
    out its experience, seniority, role and skills: plain code that works with any database. The
    second sorts the results, and is written in the database's own query language, which differs
    between today's SQLite and Supabase's Postgres. Recommended: build the first part now; write
    the second only once, in Postgres, when moving to Supabase, instead of twice.
28. **One company filling a page:** cap results per company in the top 10 (for example at 3), or
    show them all? Recommended: cap at 3, with "more from this company" available on request.
17. ~~Name?~~ Answered 2026-12-02: `openroles-india-mcp` (it started as the placeholder `india-careers-mcp`).

### From moving the work into the repo (2026-12-02)
36. ~~PGlite when no database server is set?~~ Answered 2026-12-02: yes for tests and local runs;
    the hosted mode (`--http`) refuses to start without `DATABASE_URL`.
37. ~~The eval's frozen jobs?~~ Answered 2026-12-02: `data/eval/jobs.json.gz` stays on this PC only
    for now: not in the repo, no copy elsewhere. Losing it (and `work\index.db`) means the eval
    cannot be rerun on the judged jobs.
38. ~~First refresh into the local PostgreSQL?~~ Answered 2026-12-02: a second database,
    `india_careers_v2`, and the refresh runs there; the prototype's `india_careers` is deleted once
    the new one works. *Overtaken the same day:* the first refresh went into Supabase instead, and
    works; `india_careers_v2` was never created. The prototype's local `india_careers` (its 9,503
    jobs, also in the eval's frozen file) was dropped on 2026-12-02 at the maintainer's request.
39. ~~Skill names not on the list?~~ Answered 2026-12-02: keep looking for them as words in the
    posting, with a note in the reply.
40. ~~Storage for the new schema?~~ Answered 2026-12-02: keep design A plus the full description for
    now; measure after the first refresh and move to design B or C if it nears the free 500 MB.
    Measured after two refreshes: 240 MB, 48% of the free plan (question 41).
41. ~~Rewrite only jobs that changed?~~ Answered 2026-12-02: yes, and not by trusting the dates
    boards send. Built the same day: each job carries a fingerprint of what its row is built from
    (the posting as read, the rules version, which of its paragraphs are company text) and is
    written only when that changes; company text likewise. Measured: the refresh after the one that
    filled the fingerprints wrote 6 jobs instead of 9,545 and took 9.4 minutes instead of 17–20.
    Compacting the tables once (`vacuum full`) took the database from 279 MB to 198 MB, 40% of the
    free 500 MB, which is now its live size. Design B (no stored search columns) is the next saving
    if it is ever needed.

## Tasks

### 1. Getting and storing data (current)
- **Database:** tables `companies`, `boards` (a company can have several), `jobs`,
  `refresh_runs`, `discovery_attempts` (every name tried and the result, including "uses Workday").
- **Code change:** all database access is in `src/store.ts`; rewrite it for the chosen database.
  The 24 uses across 7 files each need an `await`. Readers, location rules and text cleanup stay.
  Tests can run on an in-memory Postgres (PGlite).
- **Where it runs:** a scheduled GitHub Action refreshes and writes to the database; the host only
  answers MCP calls.
- **India only for now:** keep dropping non-India jobs and keep SmartRecruiters' India-only
  filter. Keep every India job, tech and non-tech, and tag its role type so search can filter.
  If worldwide comes back later: remove that filter (first load is about 7,000 description
  requests for Bosch and H&M alone) and give every job a country, city and remote scope
  ("Remote, EMEA") using GeoNames.
- **Worked out when saving each job:** seniority from the title, role type, whether experience is
  stated, remote checked against both location and workplace fields, a duplicate key, preview
  text, a search index weighted title > company > description.
- **Smaller downloads:** list boards without descriptions; fetch descriptions only for new jobs.
- **Keeping listings current** (Common Crawl only names boards; every listing is read live):
  - every refresh reads each board in full; a job no longer listed is marked closed, and search
    hides closed jobs. Only a successful read closes a job, so a board outage removes nothing;
  - a company stays only while it has an India job posted in the last year (`discover --recheck`);
  - old but still-open jobs: question 22.
- **"New in the last 24 hours":** a job counts if the employer posted it in the last 24 hours *or*
  this index first saw it then (catches jobs added to a board late, or reopened). `search_jobs`
  with `posted_within_days: 1` and `new_jobs_since` already exist; first-seen times mean
  something only from the second refresh on. Measured 2026-12-02: 318 India jobs posted in the
  last 24 hours, 1,483 in the last 7 days.
- **Cheaper refresh, so it can run often:** the first full load took 30 minutes, mostly 6,195
  SmartRecruiters descriptions fetched one by one; later refreshes skip descriptions already saved.
  Read Greenhouse lists without descriptions and fetch only new ones; refresh busy boards hourly and
  quiet ones every 6 hours (question 6). In Supabase: index `published_at` and `first_seen`.
- **30-day window makes downloads smaller too:** job lists carry each job's date, so descriptions
  are fetched only for jobs posted in the last 30 days (SmartRecruiters: about a third of the 6,195
  description requests in round 1, then only new jobs).
- **Storage design (measured 2026-12-02 in real Postgres, PGlite, `work\measure-pg.mjs`):**

  | Design | Jobs | Size |
  |---|---|---|
  | A. Description + stored search column (tsvector) + its index | all open, 15,196 | 147 MB |
  | A | last 30 days, 4,812 | 49 MB |
  | B. Description + search index on the expression, no stored search column | last 30 days | 26 MB |
  | C. B, with paragraphs a company repeats across its jobs stored once per company | last 30 days | 20 MB |

  - In SQLite the same data took 214 MB because its search index keeps a second full copy of the
    text (85 MB); Postgres does not.
  - The stored search column is the biggest cost (about half of A). B builds the same index from
    the text, so search finds the same jobs; ranking recomputes it only for matching jobs.
  - 40% of description text (34% in the 30-day window) is paragraphs a company repeats in every
    posting: "About us", benefits, equal-opportunity text. C stores them once per company and
    leaves them out of the search index, which also stops "Java" in boilerplate matching a search.
    `get_job` shows the job's own text followed by the company's.
  - Redis does not save storage here: it is memory, with 256 MB on the free plan. It caches popular
    searches, which offsets the ranking cost of B and C.
- **More companies, no per-company code:** code is written once per recruiting system.
  - Common Crawl harvest. Tested 2026-12-02 on crawl `CC-MAIN-2026-47`: about 84,000 archived
    Greenhouse links; the first 2,071 named 147 boards. Workable, Ashby and Lever also present.
    Each harvested name is checked against the system's feed before it is added.
  - Careers-page detector: from a company website, find the careers page and recognise the system
    by where Apply links point (`boards.greenhouse.io/x`, `x.myworkdayjobs.com`, `x.keka.com`,
    `x.darwinbox.in`…). Patterns are a data list. Websites from Wikidata and startup lists.
  - Links users pass to `get_job` queue new boards.
  - New readers: Personio and Teamtailor (public feeds answered 2026-11-23); Workday (public feed,
    but refused with HTTP 429 twice); Keka, Darwinbox, Zoho Recruit (no public feed found yet).
  - General reader for custom sites that embed schema.org `JobPosting` data: built 2026-12-06
    ("Career-site reader" above); the list of sites is still to be made.
- **Company profiles:** type, industries, headquarters country, founded, size. Sources: the
  "About us" paragraph at the top of the company's job descriptions, Wikidata, the company website.
  Not usable: Crunchbase and Tracxn (restrict reuse), LinkedIn (forbids reading by program).
- **Health and politeness:** mark boards that stop answering as stale and re-detect them; daily
  test per system; spread a refresh over hours; keep per-site request limits; put a contact
  address in `USER_AGENT`.

### 2. Search quality
Found by testing the real index through an MCP client on 2026-12-02:

| Asked | Got |
|---|---|
| Backend, Bangalore, ≤2 years, last 7 days | 18 jobs; only 2 of the top 10 were backend roles |
| Fresher developer jobs | Engineering Manager, Hardware Architect, Senior Solutions Engineer |
| Remote React | 9 jobs, including Cloudflare jobs marked "In-Office" |
| Data analyst, Pune | nothing |
| Is Razorpay / Zomato / Flipkart hiring? | "no board found" |
| New Relic job's application form | 16 required of 19, residency and sponsorship flagged (works well) |

Measured on round 1's 9,530 jobs posted in the last 90 days (`work\search-stats.mjs`):

| Skill | Jobs matching | Only through company boilerplate | In the title |
|---|---|---|---|
| Java | 793 | 109 (14%) | 77 |
| Python | 1,899 | 315 (17%) | 93 |
| SQL | 1,390 | 254 (18%) | 18 |
| AWS | 1,415 | 263 (19%) | 28 |
| Kubernetes | 824 | 135 (16%) | 13 |
| Machine learning | 515 | 223 (43%) | 23 |

- Seniority by title: manager and above 22% · lead, staff, principal, architect 13% · senior 16% ·
  junior or associate 3% · intern, trainee, fresher 1% · no level in the title 43%.
- Experience stated in 72% of jobs; 28% state none and pass any experience filter today.
- Skills are rarely in the title, so matching titles only would lose most real matches: words
  need weights by where they appear.

**Plan, in order:**
1. **Test set first.** About 30 realistic searches (role, city, experience, skills, remote,
   company type), each result judged on target or not. Score = share of the top 10 on target.
   Baseline from the 2026-12-02 test: "backend, Bangalore, ≤2 years" 2 of 10; "fresher developer" 0 of 10.
   Every change below is kept only if the score rises.
2. **Fields worked out when saving each job** (plain code, works the same in SQLite and Postgres):
   - the job's own text, apart from company boilerplate (design C's split);
   - seniority from the title: intern/fresher, junior, mid, senior, lead/staff, manager+;
   - role type from the title: backend, frontend, full-stack, mobile, data engineering, data
     science/ML, DevOps/SRE/cloud, QA, security, embedded/hardware, product, design, and non-tech
     (sales, support, operations, finance, HR…);
   - experience: stated, or inferred from the title and marked as inferred, or unknown;
   - skills: a list from the job's own text, from a skills list with synonyms (node, nodejs,
     node.js · golang, go · k8s, kubernetes · ML, machine learning), and never Java for JavaScript;
   - remote checked against both the location and the workplace field; a duplicate key.
3. **Search:** index only the job's own text, weighted title > skills > the rest; filters for role,
   seniority, skills, experience (with "drop unknown"), city, remote, company type; rank by
   relevance with a recency boost; last 30 days by default; duplicates folded into one result
   with all its cities.
4. **Tool descriptions for the AI caller:** the caller is an assistant, so it turns "fresher
   backend jobs in Bangalore" into `role: backend, seniority: entry, city: Bengaluru` itself if
   the filters are described well. Each result says why it matched (title, skills or text).
   No query parsing on the server.
5. **Score the test set again** and record the change here.

The test set and the field rules are plain code, so they can be built now and reused after the
move to Supabase; the ranking query itself is written once, in Postgres.

**Who does what** (asked 2026-12-02):

| Step | Who | When |
|---|---|---|
| Read each job and store experience, seniority, role, skills, remote, cities as columns | this server, in code | once, when the job is saved |
| Turn "fresher backend jobs in Bangalore" into filters | Claude (the MCP caller) | at each request |
| Filter and rank thousands of jobs down to the best 10–20 | this server, in the database | at each request |
| Read those few results, open details, advise the person | Claude | at each request |

Claude only ever sees the 10–20 results a call returns (about 2,000 tokens per 10), so it cannot
filter the whole list; extraction and filtering must be ours. An AI model could fill in fields
the rules miss, for new jobs only (about 300 a day), but that needs a paid API key; rules first.

**Experience extraction checked** (`work\check-experience.mjs`, 90-day jobs): read for 6,826 of
9,528 (72%); a sample of 10 read values were all correct. Of the 2,702 not read, 873 mention years:
about half are real misses ("0-2 years in B2B sales", "5–9 years in DevOps", a bare "4-6 years"
after "Additional Information") and half are company history ("55-year heritage", "over 125
years"). Fix: run the rule on the job's own text only (no boilerplate, so no company history) and
also accept "N years in/of <field>". Expected: about 400 more read. The other ~1,800 state no years
at all; for those, seniority from the title is the only signal.

**Test set and baseline** (2026-12-02, `work\tests.json`, `work\run-tests.mjs`, `work\score.mjs`):
30 searches, results judged by Claude (`work\labels-baseline.json`, kept per job in
`work\judgments.json`). Score = on-target results in the top 10, out of 10.

| Group | Score |
|---|---|
| Early-career tech (backend, Java, Python, AI, fresher, SDE 1) | 30.5/70 (44%) |
| Other tech | 87/130 (67%) |
| Non-tech | 52/70 (74%) |
| Edge (internships, remote, senior) | 30/30 |
| **All** | **199.5/300 (67%)** |

Verdicts: ✅ on target = 1 · 🟡 acceptable, okay to show but not fully = 0.5 · ❌ not = 0. The maintainer's
own verdicts override Claude's; so far q01 and q02 (2026-12-02), which moved
q01 from 3 to 3.5 and q02 from 8 to 10.

**Lessons from the maintainer's review** (q01, q02), for how fields are extracted (question 29):
- Judge by what the posting *requires*, not the title alone: a "Software Localization
  Engineer" counts for a Java search because it requires core Java and 3 years. Skills and
  experience must be read from the requirements part of a posting.
- Stated experience outranks title words: "Senior Java Developer" (3+ years) and a "Senior
  Software Engineer" with no years stated were fine for "0–3 years"; a Staff role needing 8 years
  was not for "2 years".
- Neighbouring roles are acceptable, not wrong: full-stack or Salesforce developer for a backend
  search. Rank them below exact matches instead of dropping them.
- "Intern" titles are out for someone with experience, unless the posting invites experienced
  people.
- Forward Deployed Engineer counts as backend-relevant.

What went wrong, by kind:
- **Experience and level ignored** (q01 backend ≤2 years: 3/10; q06 fresher: 0/10; q07 SDE 1:
  1/10): senior, staff and manager titles pass because their experience is unstated, and a
  "0 years" filter keeps only jobs that state nothing.
- **Too few results** (q04 full-stack Pune: 1 result; q07: 3; q09: 5; q10: 4; q13: 3; q22: 2):
  every word must appear, so a three-word search inside one city finds almost nothing, though
  the index has those jobs.
- **Wrong role from a passing mention** (q08 React frontend: 1/10; q16 Golang: 4/10; q17 AWS:
  4/10): a skill named anywhere in the text, or only in boilerplate, makes a match.
- **Repeats and one-company pages:** the same job 2–3 times (Miratech, Capco, Bosch), nine
  language variants of one Lokal App job (q27), all ten embedded results from Bosch (q19).
  Judged on target, so the score hides it; the fix is to fold repeats and cap results per company.

Next: the fixes in the plan above, then run `run-tests.mjs` again, judge only the new results, and
compare with this baseline.

### Extraction method (question 29)

Measured 2026-12-02 on the 9,520 jobs posted in the last 90 days (`work\fields-check.mjs`):
- **Fields the boards send:** SmartRecruiters (45% of jobs) sends employment type, seniority,
  workplace and department on every job, but its seniority puts 46% of its jobs in one
  "Mid-Senior Level" bucket. Lever and Ashby send employment type and workplace (87–100%), no
  seniority. Greenhouse (29% of jobs) sends almost nothing: employment type 19%, seniority 4%,
  workplace 11%. Workable and Recruitee are in between.
- **Requirements section:** 91% of postings have a recognisable heading ("Requirements", "What
  you'll need", "Qualifications"…) in their own text, so rules can find that part.
- **Role from the title by rules:** 93% get a role, but 12 of 40 random titles were wrong
  (about 70% right): construction "QA/QC Engineer" taken as software testing, "Piping & Space
  Management Engineer" as software, "KAM Manager" not as sales, ".NET + Angular" as frontend
  instead of full-stack; 13% land in a catch-all bucket. 7,504 distinct titles, 4,386 after
  removing codes and locations: too many variants for hand-written rules.
- **Seniority:** after title words and stated years, 15% are still unknown.
- **Skills from a list of 53 skills with synonyms:** at least one found in 76% of tech jobs,
  3.9 per job; 3,729 matches that came only from boilerplate are now ignored. A list cannot tell
  required from nice-to-have, and ambiguous words (Go, REST, Excel, Git) need context.
- **Experience:** correct when read (10 of 10 checked); 2 of the 40 sampled jobs had "20 years"
  taken from company history, which the own-text rule removes.
- A job's own text is short: median 2,500 characters (about 700 tokens), 90th percentile 5,200.

**Method per field** (one pipeline, run when a job is saved; each field takes the cheapest
source that is reliable for it, in the order board field → rules → AI model; every stored value
records which method produced it and its version, so one field can be recomputed alone):

| Field | Method | Why |
|---|---|---|
| Own text vs company boilerplate | rules | paragraphs a company repeats; exact |
| Requirements section | rules | 91% have a heading |
| Cities, remote / hybrid / onsite | rules + board field | board gives workplace except Greenhouse |
| Employment type, internship | board field + title words | Greenhouse rarely sends it |
| Experience | rules on own text; AI model when rules find nothing | rules are accurate but miss 28% |
| Seniority | title words + stated years + board field; AI model when all are silent | 15% unknown after rules |
| Role type and a standard job title | AI model, rules as a cross-check | title rules about 70% right |
| Required and nice-to-have skills | AI model, mapped onto a skills list that it also grows | a list cannot tell required from optional |
| Salary | board field only | 0.8% have one |
| Company type and industry | AI model once per company, plus Wikidata | 958 companies, one-off |

The AI model reads only the job's own text (not boilerplate) and returns JSON; rules then check
its answers: an experience figure must appear in the quoted sentence, and skills must map to the
skills list or be queued as new candidates for review.

**Cost of the AI model** (Anthropic prices checked 2026-12-02; assumes about 1,500 tokens in and
300 out per job; "batch" = Anthropic's batch API, half price, results within hours):

| Model | 9,500 jobs once | 300 new jobs a day | A month of new jobs |
|---|---|---|---|
| Claude Haiku 5.5 | about $2.90 ($1.45 batch) | about $0.09 | about $2.70 ($1.35 batch) |
| Claude Sonnet 5.5 | about $57 ($28 batch) | about $1.80 | about $54 ($27 batch) |
| Claude Opus 5.5 | about $114 ($57 batch) | about $3.60 | about $108 ($54 batch) |

Needs an Anthropic API key (billed apart from the Claude subscription). Which model is enough is
measured on the extraction test set (question 33), not assumed.

**Without any AI model** (asked 2026-12-02). Measured on the same 9,520 jobs:
- The board's department field is filled almost everywhere but coarse: 1,336 different values,
  led by Engineering 1,486 · Other 520 · Sales 416 · Information Technology 266 · Customer
  Service 260 · Finance 204. It separates sales, finance or support from engineering, but
  "Engineering" mixes software with mechanical and civil work.
- Titles are a long tail: the 500 most common (cleaned) titles cover 52% of jobs, the 2,000 most
  common 75%. A hand-made title list cannot cover them all.
- 31% of postings have their own "Nice to have" / "Preferred" heading, so rules can split required
  from optional skills there; for the rest, skills are only "mentioned".

| Field | Without AI | Expected |
|---|---|---|
| Boilerplate, requirements section, cities, remote, internship, employment type | rules + board fields | good |
| Experience | rules on own text | good where stated; ~1,800 jobs stay unknown |
| Seniority | title words + years + board field | about 15% unknown |
| Skills | a skills list grown from a free public list (ESCO's skills, or O*NET's technologies) | found well; required vs optional only for the 31% with headings |
| Role and standard title | title words + department field + the alternative titles in ESCO's free occupation list | better than today's ~70%, not measured yet; a long tail stays uncategorised |

Middle way, still free: a small model that runs on this PC (no API, no bill) to match a title to
the nearest standard title ("SDE II" ≈ "Software Engineer 2"). The AI model stays an optional
layer: rules first, a model only for fields where rules fall short on the test set.

**How many rules?** The first few rules per field give most of the gain; after that each new rule
fixes fewer jobs, and some gaps are in the data, not the rules:

| Field | Big early gains | Where it flattens |
|---|---|---|
| Experience | 3–5 more phrasings ("N years in X", a bare "4-6 years") read about 400 more jobs | ~1,800 jobs state no years: no rule can find what is not written |
| Seniority | title words + years + board field | ~15% say nothing about level |
| Role | a few context rules: department field ("QA/QC" under Construction is not software testing), company industry | titles are a long tail: the 500 most common cover 52% of jobs, the 2,000 most common 75%; the words left unmatched are spread thin (after "commis" 69 and "architect" 60, each word covers about 15–25 jobs) |
| Skills | growing the list from 53 to a few hundred skills with synonyms | rare skills; required vs optional is capped at the 31% of postings with their own headings |

More rules also start to clash (order matters: "Senior Designer – BIM" is construction design,
not UI design), so every batch of rules is checked on the extraction test set: keep a batch only
if the score rises without breaking other jobs, and stop adding when a batch gains under about
2 points.

### First rules and search, built and tested (2026-12-02)

Built in `work\` (nothing in the repo yet), on Postgres:
- `extract.mjs`: the rules. Own text vs boilerplate (repeated text is dropped only outside the
  requirements, since a company may post the same requirements for several jobs), requirements and
  nice-to-have parts, experience, level, role tags (several allowed, none rather than wrong; near
  roles kept apart as partial matches), skills (about 120, with synonyms; required / nice /
  mentioned), workplace, employment type, a key for folding repeats.
- `load-pg.mjs`: loads the 9,514 jobs of the last 90 days with those fields; 147 MB with stored
  search columns (design A; could be trimmed by indexing the parts instead of storing a whole copy).
- `search.mjs`: words weighted by place (title > skills > requirements > rest) and by rarity (so
  "developer" counts less than "backend"); every word counts, not all required; filters for role,
  skills, level (with stated years that fit it), experience, city, remote, employment type; strong /
  partial label with why; repeats folded; "similar jobs in other cities" for thin city searches.
  5–250 ms a search.
- `db.mjs`: with `DATABASE_URL` set, the local PostgreSQL 17 (database `india_careers`), later
  Supabase; without it, PGlite (the Postgres engine inside Node, data in `work\pgdata`).

Extraction, before → after: experience read 72% → 74%; level 85% → 89%; role 93% (12 of 40 sampled
wrong) → 82% (35 of 40 right, 5 left without a role); repeats folded: 1,646 jobs into others.

Scores on all 30 searches (2026-12-02, final runs on the local PostgreSQL 17), from independent
judges (Claude agents that saw none of these files; `work\judge-a/b/c.json`), the maintainer's own verdicts
taking precedence; on target in the top 10, a repeat of one opening in the same list scored 0:

| | Baseline | Rules, same inputs (v1) | Rules + new filters (v2) |
|---|---|---|---|
| Early-career tech searches | 39% | 54% | **66%** |
| Other tech | 62% | 72% | **75%** |
| Non-tech | 66% | 71% | **74%** |
| Edge (internships, remote, senior) | 85% | **97%** | 83% |
| **All 30** | **60%** | **70%** | **73%** |

- The baseline wasted 15 of its 300 slots on repeats; the new runs none.
- Biggest gains: full-stack in Pune 1 → 9, fresher 1 → 6.5, SDE 1 → 5, data analyst in Pune
  3.5 → 8.5, data engineer in Bangalore 4.5 → 7.5, remote support 5 → 7.5.
- Still weak, mostly too few such jobs in 958 companies, not ranking: React in Hyderabad 1.5,
  UI/UX in Mumbai 1.5, QA in Chennai 3, remote Python backend 3.5. These searches now also say how
  many similar jobs other cities have.
- Fixed during testing: boards labelling senior jobs "Internship" (SpaceX_Global, QAD); the finance
  rule matching "valuation" inside "Evaluation"; and a ranking bug where a job with no stated years
  made the strong-match test null, which sorted partial matches above strong ones.
- v2's inputs were drafted by Claude, who also wrote the rules: read v2 with that in mind.
- Speed on the local PostgreSQL 17: median 103 ms a search, slowest 630 ms; loading 9,503 jobs 72 s.

### Moved into the repo (2026-12-02)

Step 1 of "Next, after data and search", built in `src/` as TypeScript on Postgres:
- `db.ts`: one Postgres interface; node-postgres for a `postgres://` URL, PGlite otherwise (a
  folder, or in memory for the tests and the eval).
- `extract.ts`: the rules of `work\extract.mjs` with the same behaviour (patterns copied as they
  were), plus the split of a posting into the job's own text and its company's text for `get_job`.
- `search.ts`: `work\search.mjs` with the same ranking; "now" is passed in so the eval can fix it,
  and equal results are ordered by id, so a run repeats exactly.
- `store.ts`: the schema of `work\load-pg.mjs` plus what the refresh needs (closed date, first and
  last seen, the full description, the board's own workplace and employment-type fields). Each
  board's boilerplate is stored once (`company_text`); paragraphs on 3+ boards are kept under
  board `*`. Jobs posted more than 90 days ago are not written, and older rows are dropped.
- `refresh.ts`: reads every board, then works out the paragraphs common to many boards (from the
  boards just read and, for the others, what is stored), then writes each board. Descriptions are
  fetched only for jobs in the 90-day window. Repeats are folded at search time by the fold key
  stored with each job.
- Tools: `search_jobs` gains `role`, `skills`, `level`, `employment_type`; each result has `match`,
  `why` and `openings`; thin city searches get `similar_in_other_cities`; the role names and the
  skills list are in the tool's description. It shows the last 30 days unless asked, sorted by
  relevance whenever anything but place and date narrows it. `get_job` returns `text` and
  `company_text` apart, with level, experience, roles and required / nice-to-have / mentioned skills.
- Company list: round 1's 958 companies in `data/companies.json`; the five exclusions in
  `data/seed.json`.
- `npm run eval`: the frozen round-1 jobs are loaded through the same store code a refresh uses,
  "now" is fixed at 2026-12-02 09:20 UTC (when the verdicts were given), and the 30 searches are
  scored against `eval/verdicts/` (the maintainer's first). `--params v1` runs the old inputs.
- Tests: one per lesson in the rules (`test/extract.test.ts`), and new store tests for the 90-day
  window, boilerplate, folding, strong / partial, other cities and unknown skills; all on PGlite in
  memory, no server needed.

Measured on the frozen 9,503 jobs:

| | Prototype (local PostgreSQL 17) | Repo (PGlite in memory) |
|---|---|---|
| With the new filters (v2) | 219.5/300 (73%) | **219.5/300 (73%)**, every group equal |
| Same inputs as the baseline (v1) | 210.5/300 (70%) | **210.5/300 (70%)**, every group equal |
| Search, median / slowest | 103 / 630 ms | v2: 24–42 / 800–1,520 ms over 4 runs; v1: 557 / 1,537 ms |
| Loading the jobs | 72 s | 67–111 s |

PGlite in memory is slower on word searches than the PostgreSQL server; speed on the server is
measured with question 38.

- One scoring rule added to the eval: a result nobody judged takes the verdict given to another
  copy of the same opening (same fold key) in the same search, as a repeat already scores 0. The
  ordering by id showed the other of two identical Sago postings in q26 ("Panel Helpdesk Trainee -
  (Voice)" and "Panel Helpdesk Trainee (Voice)"); without the rule that run scored 218.5.
- Changes beyond the prototype: skill names not on the list (question 39); the preview text
  (section 3).
- Not done: the first refresh into a Postgres server (question 38), so the node-postgres path and
  the size of the new schema (question 40) are unmeasured. Committed on branch `postgres-search`.

### Guardrails (2026-12-02)

In place:
- **Leaks:** a local pre-commit check (in `.git/hooks`, never pushed) refuses a commit that stages a
  git-ignored private file, any email address but the GitHub noreply one, a non-noreply author, or
  a personal detail from a git-ignored word list. On GitHub: secret scanning and push protection.
- **The public history:** `main` cannot be force-pushed or deleted, by anyone.
- **Dependencies:** vulnerability alerts and Dependabot security updates.
- **Data:** a board with open jobs that suddenly lists none keeps them open for one read; they close
  only if the next read lists none either (`held` in the refresh stats). A board that fails to read
  keeps its jobs, as before.
- **Callers:** tool input has size limits (query 200 characters, 15 skills, 10 roles, ids and links
  500); only the first 12 words or phrases of a query count, with a note.
- **Employers' sites:** at most 3 requests at once per site, spaced, retried with Retry-After, 60 s
  timeout; the user agent names the public repo.

To add with Supabase:
- Row-level security on every table (Supabase serves tables in its default schema through an
  automatic web API reachable with a key that is public by design); the server connects as owner.
- Two database logins: the refresh writes, the public server only reads; `get_job`'s live check
  stops writing on the public server.
- A statement time limit (about 5 s) for the server's login.
- `DATABASE_URL` only in GitHub and Vercel secrets.

To add before the public endpoint (question 16): a rate limit per caller (Upstash), and a cap on,
or no, live lookups (`find_company`, `check_live`, `get_application_form`).

### First load into Supabase (2026-12-02)

Project in Mumbai (ap-south-1), standard Postgres 17, reached through the session pooler (the
direct address is IPv6 only, which GitHub Actions cannot reach). Recommended at creation: Data API
off, automatic API grants off, automatic row-level security on. `DATABASE_URL` is in
the maintainer's git-ignored `.env` and in the repo's Actions secret. Row-level security is on for
every table and Supabase's web-API roles have no grants.

| | 1st (this PC) | 2nd (this PC) | 3rd (GitHub) | 4th: fingerprints filled | 5th: only changes |
|---|---|---|---|---|---|
| Boards read | 924 of 958 | 957 of 958 | 957 | 957 | 957 |
| Open jobs | 8,991 | 9,547 | 9,548 | 9,545 | 9,542 |
| Jobs written | all | all | all | 9,545 (once) | **6** |
| Descriptions fetched | 4,257 | 9 | 10 | 7 | 8 |
| Time | 28 min | 20 min | 39 min | 17 min | **9.4 min** |

`ashby/cursor` is gone (board not found). The GitHub refresh is slower because its machines are
in the US and every write crossed to Mumbai; with only changes written, that cost mostly goes. In
the 3rd refresh the empty-board guard held `greenhouse/stratainformationgroup` (its one job
vanished); the next read agreed and closed it.

- The first refresh found a bug the frozen eval jobs could not show: 19 Workable boards list some
  jobs twice, and one multi-row insert cannot write a row twice, so those boards were refused.
  Repeats are now merged into one job (their cities and locations joined) before writing.
- Fields read on the live jobs: role 82%, level 88%, experience 74%, a skill 61%; 9,548 jobs fold
  into 7,915 openings; 4,861 posted in the last 30 days.
- Size: 240 MB after the 2nd refresh (long text 189 MB, rows 17 MB, search index 14 MB); 198 MB
  (40%) once only changes are written and the tables compacted: question 41.
- The 30 test searches on the live jobs, from this PC: about 200 ms each once warm; the first
  search after a load took 5–12 s while nothing was cached. Thin: fresher software (q06) and React
  in Hyderabad (q08) have 2 strong matches each.
- Tests no longer run reliably on the maintainer's PC while other programs hold most of its memory
  (each test file starts PGlite); they run one file at a time, and GitHub runs them on every push.

### 3. Preview text
The `snippet` is the first 240 characters of the description, usually the company's "About us"
paragraph. Show the role part instead (that "About us" text feeds company profiles).
**Started 2026-12-02:** the snippet is now the first 240 characters of the job's own text, with the
company's repeated paragraphs left out. Still to do: skip a leading heading ("About the role"), and
a company's one-off "About us" on boards with a single posting (nothing repeats there to detect).

### 4. Hosting
- Vercel Hobby: non-commercial use only, 300 s per function, scheduled jobs possibly once a day
  (Vercel's docs disagree). So the refresh runs in GitHub Actions, not on Vercel.
- Rewrite the entry point as a Vercel function; request handling is already one call at a time.
- No API key for a free server; protect it with a rate limit instead (question 16).
- Before going public: questions 13–15.

### Optional: Upstash Redis (learning goal)
Free plan (checked 2026-12-02): 500,000 commands a month (about 16,000 a day), 256 MB, one
database. It is reached over HTTPS, so it works from Vercel functions. Postgres stays the store
of record; Redis holds only short-lived or counted things. Uses, most useful first:

| Use | What it does | Redis feature |
|---|---|---|
| Rate limit the public endpoint | Caps calls per person per minute; answers question 16 | Upstash's `@upstash/ratelimit` library |
| Cache live lookups | `find_company` (about a day), `get_application_form` (a few hours), `check_live` (an hour): repeat calls are instant and employers' sites are not asked twice | keys with an expiry |
| Cache popular searches | Same search, same answer until the next refresh; the refresh number is part of the key, so a refresh clears it | keys with an expiry |
| Refresh lock | Stops two refreshes (a scheduled one and a manual rerun) running at once | `SET` with `NX` and an expiry |
| Queue new careers links | Links users pass to `get_job` wait for the next discovery run | a list |
| Usage counts | Calls per tool per day, most-searched words and cities: shows which companies and sources to add next | counters, sorted sets |

Budget: at about 3 commands per MCP call (rate limit, cache, counter), the free plan covers
roughly 5,000 calls a day.

Not for: storing jobs or full-text search. Postgres does both.
