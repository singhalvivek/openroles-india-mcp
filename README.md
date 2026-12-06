# openroles-india-mcp

An MCP server for **jobs located in India, read straight from employers' own careers boards**.
Every job links to the employer's real application form, carries the date the employer first
published it, and, for most boards, the questions its application form will ask.

Sources are the applicant tracking systems that publish their job boards through public APIs or feeds:
**Greenhouse, Lever (US and EU), Ashby, SmartRecruiters, Workable, Recruitee, Personio, Teamtailor, Keka,
Zoho Recruit, SAP SuccessFactors career sites, Oracle Recruiting Cloud and Eightfold.** Job boards
whose terms forbid automated reading (Naukri, LinkedIn, Indeed, Apna, Instahyre, foundit, Cutshort)
are deliberately not sources, so a job posted only there is not here.

## Coverage (company list round 1, 2026-12-02)

| | |
|---|---|
| Employers with jobs in India | **958** (boards named in the Common Crawl web archive, each checked for an India job) |
| Open jobs in India | **15,196**; the index kept those posted in the last 90 days (9,503 then); since 2026-12-06 it keeps 30 days |
| Posted in the last 7 / 30 days | 1,709 / 4,836 |
| Top cities | Bengaluru 5,186 · Pune 1,255 · Mumbai 1,115 · Hyderabad 898 · Gurugram 896 · Delhi 796 · Chennai 626 |

On 2026-12-06, 51 more employers joined through the new readers (Keka, Zoho Recruit, SuccessFactors,
Oracle, Eightfold): Wipro, Kotak Mahindra Bank, Mahindra, Tata Motors, Hero MotoCorp, Havells, Marriott,
Citi, Qualcomm, JPMorgan Chase and others, listing about 17,800 India jobs (fewer within 30 days: Kotak's
board keeps postings for months, and many boards post one opening per city or branch, folded in search).
Many large Indian employers (Razorpay, Zomato, Flipkart) use systems not covered yet. Keka, Zoho Recruit,
SuccessFactors, Oracle and Eightfold were added on 2026-12-06, after these counts; their boards are added by hand
or by discovery (Keka and Zoho Recruit only). The first
full load took 30 minutes, mostly SmartRecruiters descriptions fetched one by one; later refreshes
fetch descriptions only for new jobs. The plan, decisions and open questions are in `docs/PLAN.md`.

## Tools

There are two servers with different tool sets. **Your own server** (stdio, or `npm run start:http`)
has every tool, including the ones that read an employer's site live. **The public endpoint**
(`https://openroles-india.vercel.app/mcp`) answers from the index only: it has no
`get_application_form`, and no live reads in `get_job` or `find_company`.

| Tool | What it returns | Public endpoint |
|---|---|---|
| `search_jobs` | India jobs by role, skills, level, years of experience (`max_experience_years`, and `min_experience_years` for a person who rules out jobs below them), employment type, city, remote, company, ATS, days since posting (30 by default), and words weighted by where they appear (title > skills > requirements > rest; company boilerplate is not searched). City takes one city or a list (jobs in any of them), and old names work (Bangalore, Gurgaon); with no city it searches all of India. `walk_in: true` finds walk-in drives whose days are still ahead; `strong_only: true` leaves out partial matches. Each result is a **strong** or **partial** match with why (words are strong when one is in the title or the job asks for every one: title, required skills or requirements); repeats of one opening come back once with all their cities; a thin city search says where else the same search matches. | yes |
| `get_job` | One job in full, by id or by careers link, or up to 10 jobs in one call (`ids`), with its walk-in drive days when it is one: the job's own text apart from the company's boilerplate, with its level, experience, roles and required / nice-to-have skills. On your own server a link to a job not yet indexed is read live, and `check_live: true` re-reads the board to confirm the job is still open. | index only: no `check_live`, no links outside the index |
| `get_application_form` | The form's questions (label, required, type, options), with flags for the ones that can rule a candidate out: residency, work authorization, language, CTC, notice period, declarations, background checks, recorded interviews. Greenhouse, Lever, Ashby, Recruitee. Read live. | no |
| `new_jobs_since` | Jobs first seen, and jobs closed, since a date: for alerts and digests. Narrow it by words, city (one or a list), company or remote. | yes |
| `find_company` | Which ATS an employer uses, its board name and India job count. Looks in the index; on your own server it then tries the name live on every ATS whose boards are named after the employer. | index only |
| `list_companies` | Employers in the index with their open India jobs; filter by name, city (one or a list) or ATS. | yes |
| `index_status` | Coverage and freshness: companies, open jobs, per ATS and city, last refresh. | yes |

## Quick start

Needs Node 22.13 or later. The index is Postgres: set `DATABASE_URL` to a Postgres server (a local
PostgreSQL, or Supabase), or leave it unset to use PGlite, the same Postgres running inside Node,
with its data in `data/pgdata` (or `PGLITE_DIR`). Set it in the environment, or in a git-ignored
`.env` in the repo (copy `.env.example`); the environment wins, and the tests never read `.env`.

```bash
npm install
npm run refresh        # reads every board in data/companies.json into the index (30 minutes the first time)
npm run sites          # reads the career sites in data/sites.json (none listed yet; see "Career sites")
npm run coverage       # what the index holds
npm test               # unit tests, no network, no database server (PGlite in memory)
npm run eval           # the search test set: 30 searches, scored against judged results
npm run smoke          # one live board per ATS
```

**The search test set.** `npm run eval` loads a frozen set of jobs (the 9,503 of round 1, made once
with `npm run eval -- --freeze <round-1 index.db>` into `data/eval/`, not committed) through the
same code a refresh uses, runs the 30 searches in `eval/tests.json` and scores the top 10 of each
against the verdicts in `eval/verdicts/`. Keep a change to the rules or the search only if the
score holds or rises.

### Use it from Claude Code, Claude Desktop or Cursor (stdio)

Launch it through tsx's CLI by absolute path, so it works from any working directory and nothing
but the protocol reaches stdout (`npm start` prints a banner there):

```bash
claude mcp add openroles-india -- node "/path/to/openroles-india-mcp/node_modules/tsx/dist/cli.mjs" "/path/to/openroles-india-mcp/src/main.ts"
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "openroles-india": {
      "command": "node",
      "args": ["/path/to/openroles-india-mcp/node_modules/tsx/dist/cli.mjs", "/path/to/openroles-india-mcp/src/main.ts"]
    }
  }
}
```

### Host it (Streamable HTTP)

```bash
DATABASE_URL=postgres://… API_KEY=<a long random key> npm run start:http -- --port 8080 --refresh-every 6
```

The hosted mode needs `DATABASE_URL`, a Postgres server (Supabase in production), and refuses to
start without it; PGlite is for tests and local runs. The endpoint is `POST /mcp`, stateless, with
`Authorization: Bearer <key>` when `API_KEY` is set; `GET /health` returns the index status. It
binds to 127.0.0.1 unless `HOST` says otherwise. `--refresh-every <hours>` keeps the index fresh in
the same process. Or with Docker:

```bash
docker build -t openroles-india-mcp .
docker run -p 8080:8080 -e DATABASE_URL=postgres://… -e API_KEY=<key> openroles-india-mcp
```

### The public site and public MCP endpoint (Vercel)

The Next.js app at the repo root (`app/`, `components/`, `lib/`) is the public website and the
public MCP endpoint, deployed on Vercel (region `bom1`). Design and decisions: [docs/PUBLIC-SITE.md](docs/PUBLIC-SITE.md).

- `POST /mcp`: stateless Streamable HTTP with the index-only tools (`search_jobs`, `get_job`,
  `new_jobs_since`, `find_company`, `list_companies`, `index_status`). Nothing reads an employer's
  site live, applies or writes; `get_application_form` and live lookups stay on the maintainer's
  own server.
- `/`: one search in three views (departure board, gazette, map); landing pages per city, city and
  role, role and employer; `/connect`, `/how-it-works`, `/status`, `sitemap.xml`, `llms.txt`.
- `GET /feed`: any search as an RSS feed, with `/api/search`'s parameters (`/feed?role=backend&city=Pune,Bengaluru`,
  `/feed?walk_in=true`), the newest 50 close (strong) matches. Job alerts with no account, no email and nothing stored
  about the reader. Shared from Vercel's CDN for 30 minutes; a miss counts against the website's
  rate limit. The search page links its feed, landing pages announce theirs (`<link rel="alternate">`),
  and `search_jobs` on the public endpoint answers with `feed_url`, so an AI can hand it on.
- Limits per caller (a salted hash of the IP address; IPv6 by its /64): 10 tool calls a minute and
  400 a day, counted in Upstash Redis; answers are cached there until the next refresh.
- The index is refreshed every 2 hours by the GitHub Actions workflow `refresh`, started by an
  Upstash QStash schedule (free plan) through the workflow's dispatch API. GitHub's own schedule
  stays as a fallback but is not relied on: on the free plan it ran every 8 to 10 hours. A refresh
  that starts within the hour of the last one does nothing (`--force` overrides).
- The site reads through a read-only database login (`db/web-login.sql`).
- The maintainer controls it from their own PC: `npm run admin -- status`, `maintenance on|off`,
  `limits set mcp.perMinute 10`, `block <caller>`, `refresh-now`, `cache clear`.

Vercel environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the `openroles_web` login's transaction-pooler string (port 6543) |
| `CALLER_SALT` | a long random string |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | the Upstash database's REST address and token |
| `SITE_URL` | only when the site is not at `https://openroles-india.vercel.app` |

## The data

| File | What | Committed |
|---|---|---|
| `data/companies.json` | **The company list**: which ATS and board name each employer uses, with its India job count when last checked. This is the asset; review and edit names freely. | yes |
| `data/seed.json` | Inputs to discovery: employer names to try, and known board names. | yes |
| `data/sites.json` | Employers' own career sites for `npm run sites`: host, name, sitemaps, and a pattern for the URLs of job pages. Empty so far. | yes |
| The index | Postgres (`DATABASE_URL`, else PGlite in `data/pgdata`): every India job posted in the last 30 days, open or recently closed, with the fields the rules read from it, built by `npm run refresh`. | no |
| `eval/` | The search test set: searches, the filters a caller would pass, independent judges' and the maintainer's verdicts, reference runs. | yes |

**Growing the list.** Add names to `data/seed.json` (or to a git-ignored `data/seed.local.json`, merged in when present) and run `npm run discover`: each name is tried
on every ATS under a few spellings (not SuccessFactors, Oracle or Eightfold, whose boards live on each
employer's own host: put those under `boards` in the seed), and each board with a job in India **published in the last
year** joins `companies.json`. `npm run discover -- --name "Razorpay"` tries one name and prints what
it finds, writing nothing.

**Keeping it clean.** A guessed name can land on the wrong board, so three rules keep the list honest:

- **Fresh jobs only.** Abandoned SmartRecruiters accounts keep years-old postings live, so a board
  whose India jobs are all over a year old stays out.
- **No test postings.** Titles like "test", "Deauth Test" or "do not apply" are dropped everywhere.
- **Employers only.** `exclude` in `data/seed.json` names boards kept out, with the reason:
  aggregators that repost other employers' jobs (Jobgether), job boards posting their clients' jobs
  (Apna's Workable), test accounts.

`npm run discover -- --recheck` reads every listed board again and drops those that no longer
qualify (a board that cannot be read is kept until a read says otherwise). Names come from each
board where the ATS gives one, tidied ("Careers at KKR" → "KKR"); Lever and Ashby give none, so
check those names by eye. The refresh always uses the name in `companies.json`.

## How it reads other companies' servers

These are employers' public job boards, so the refresh is built not to look like an attack:

- at most 3 requests in flight to one host, their starts spaced 150 ms apart; Eightfold, which answers 429
  even to one request every 2 seconds, gets one request at a time, 3 seconds apart. Systems that give each
  employer a subdomain (Personio, Teamtailor, Recruitee, Keka, Zoho Recruit, Eightfold) count as one host;
- 429 and 5xx answers are retried, honouring `Retry-After` (up to 60 s);
- each board is read once per refresh, and SmartRecruiters, Oracle and Eightfold descriptions only once per job;
  tool calls are answered from the index, never by re-reading the boards (except, on your own server
  only, `get_job`'s `check_live`, `get_application_form` and `find_company`'s live probe, one board each);
- a board that fails keeps its jobs as they were: only a successful read can close a job. A board
  the ATS says no longer exists (moved or deleted) counts as a read that lists nothing: its jobs are
  held once, and close when the next read agrees.

`USER_AGENT` sets the user agent the refresh sends. The default, `openroles-india-mcp/<version>
(+<repo URL>)`, tells employers' systems who is reading and where to write; a fork run at scale
should name its own address.

## Notes on each source

| ATS | List | Description | Form questions | Notes |
|---|---|---|---|---|
| Greenhouse | public board API | in the list | public API (`?questions=true`) | dated by `first_published`, never `updated_at` |
| Lever | public postings API (US, EU) | in the list | read from the apply page (labelled inputs, and the employer's own questions as JSON) | names no employer: the board's name is used |
| Ashby | public posting API | in the list | the GraphQL endpoint Ashby's own job pages use | names no employer |
| SmartRecruiters | public postings API, filtered to India on its side | one call per job, fetched once | not published | any company id answers 200, so discovery requires at least one job |
| Workable | account widget (one call, with descriptions) | in the list | not published | |
| Recruitee | public offers API | in the list | in the list (standard fields and open questions) | each board is its own subdomain |
| Personio | public XML feed (`<board>.jobs.personio.de/xml`) | in the list | not published | offices are names only, no country: India where an office names an Indian city |
| Teamtailor | public RSS feed (`<board>.teamtailor.com/jobs.rss`) | in the list | not published | locations come with their country |
| Keka | the JSON its careers page loads (`<board>.keka.com/careers/api/embedjobs/default/active/<portal id>`) | in the list | not published | the board is the subdomain; the portal id is read from the careers page on each read. A job with no location is left out |
| Zoho Recruit | the careers page's job JSON (`<host>/jobs/Careers`) merged with the site's RSS feed (`/jobs/Careers/rss`) | the feed's, else the page's (some sites cut it short) | not published | the board is the host (`acme.zohorecruit.in`, or the employer's own domain). The page has city and country fields but may list only some jobs; the feed lists all but gives the location as text, and can be turned off |
| SuccessFactors | each career site's Google Base feed of every job (`<host>/sitemal.xml`; `/services/` is closed to robots) | in the list | not published | the board is the host (`careers.tatamotors.com`). No posting date: a job is dated when first seen. Feeds run to 49 MB and 3 minutes (Wipro), so the read has a 10-minute timeout, and a board is read once a day, not every refresh. A host behind a bot challenge (`jobs.sap.com`) is not read |
| Oracle Recruiting Cloud | the candidate site's public REST resources, filtered to India on Oracle's side | one call per job, fetched once | not published | the board is `<host>/<site>` (`eeho.fa.us2.oraclecloud.com/CX_45001`). A site number the host lacks answers with the host's jobs, so boards come from careers links, never guesses |
| Eightfold | the career site's search API (`/api/pcsx/search`), filtered to India on its side, 10 a page | one call per job, fetched once | not published | the board is `<host>/<company domain>` (`qualcomm.eightfold.ai/qualcomm.com`); a careers link names the domain in `?domain=`. Tightly rate limited |

### Career sites

Employers whose systems have no public feed often publish their jobs on their own career sites as
schema.org `JobPosting` data, for Google for Jobs. `npm run sites` (`src/sites/`, the workflow
`sites`) reads such sites, listed by hand in `data/sites.json`
(`{ "host", "name", "sitemaps": [...], "job_pattern": "<regex for job-page URLs>" }`). The reader
is built and tested; **no site is listed yet**, so the index holds no job from one. Their jobs come
under `ats: "site"`, with ids `site:<host>:<page path>`.

How it reads:

- each pass asks only for the site's sitemaps (indexes followed, at most 20 files), as conditional
  requests: an unchanged sitemap answers 304 and nothing more is fetched;
- a job page is read once, when its URL first appears or its `lastmod` moves, and only if
  robots.txt allows it; pages found outside India, without `JobPosting`, expired or gone are
  remembered and not read again (for 180 days);
- at most 50 pages a site a pass, one request a second to each site (fewer pages where robots.txt
  asks for a slower pace), 20 sites at a time;
- a job closes when its URL leaves the sitemap (a sitemap that suddenly lists nothing is believed
  only on the second read), when its page answers 404 or 410, or when it passes `validThrough`;
- above 420 MB of database no page is read, though sitemaps still close jobs.

What it never does: retry a refusal another way. A site answering 403 or 429, or a bot challenge
("Just a moment...", a captcha), is counted as refusing; it is not retried with other headers,
another user agent or another tool. After 3 refusals in a row it is not read again and its jobs
close. Pages whose jobs exist only in JavaScript are not read (there is no browser), and no
application form is read.

**Before charging anyone:** read each ATS's API terms. These endpoints are public and widely used
by aggregators, but "public" is not the same as "licensed for resale", and Ashby's form endpoint is
an internal one its pages use.

## Walk-in drives

A posting that asks people to come to an office on given days ("Walk-in Drive - 21st October",
"Interview mode: Walk-in") is labelled `walk_in`, with the days it names (`src/walkin.ts`):
read from the title and the job's own text, "walk-in freezer" and the like left out, a date
without a year taking the posting's. Search results and `get_job` say `passed` once the last day is
behind us (India time): boards often keep a drive listed after it is over. The posting itself is
shown as published.

## Not done yet

- **Darwinbox** is widely used in India, but its career sites are behind Cloudflare and render only in
  JavaScript: not read. **Freshteam** is shutting down, and **Taleo** is being retired by Oracle, so
  neither is worth a reader.
- **Workday** (2026-12-05): an adapter is written and tested on the `workday-adapter` branch, but
  Workday's Cloudflare front answers the refresh's requests with HTTP 429 even at a polite pace
  and with an honest user agent. Getting past that would be evading bot protection, so Workday is
  not a source until Workday allows automated reads.
- **More SuccessFactors, Oracle and Eightfold boards**: each lives on the employer's own host, so
  names cannot be guessed; boards come from careers links and a hand-made list.
- **TurboHire** (robots.txt disallows everyone but Googlebot) and **PeopleStrong** (its own site's
  robots.txt disallows the `/api/` path its customers' career portals serve jobs from) are not read.
- **Employers' own career sites**: the general reader for sites that publish schema.org
  `JobPosting` data is built ("Career sites" above), but its list of sites is still empty. A pilot
  over 1,500 Indian companies from Wikidata (2026-12-06) found few such sites: most have no sitemap of
  job pages, and many use a hiring system instead (Darwinbox most often).
- **Packaging and billing**: an Apify listing (or another marketplace), pricing, and per-customer keys.
- **The company list is only as wide as the seed.** Sources for more names: funding databases,
  startup lists, and every careers link customers pass to `get_job`.

## Layout

```
src/ats/        one adapter per ATS: list a board, get a job, read its form (site.ts: one career-site page)
src/sites/      the career-site reader: JSON-LD JobPosting, sitemaps and robots.txt, what it remembers, a pass
src/india.ts    is a location in India, and which cities (canonical names)
src/text.ts     HTML to text, dates, experience years, salary formatting
src/extract.ts  the rules: own text vs boilerplate, requirements, experience, level, roles, skills, workplace
src/walkin.ts   walk-in drives and the days they name
src/db.ts       one Postgres connection: node-postgres for a server, PGlite otherwise
src/store.ts    the index in Postgres: writing boards, jobs, companies, runs
src/search.ts   search: filters, weighted words, strong / partial with why, repeats folded
src/refresh.ts  reads every board into the index (30 days kept), under a Redis lock
src/discover.ts finds which ATS and board an employer uses
src/server.ts   the MCP tools: every tool for the maintainer's server, the index-only ones for the public
src/main.ts     stdio or Streamable HTTP entry point
src/public.ts   the public MCP endpoint and the website's search: gate, cache, usage counts
src/gate.ts     maintenance, blocked callers, rate limits per caller
src/kv.ts       the small Redis surface (Upstash, or memory in tests)
src/settings.ts the public site's settings, from the settings table
src/site.ts     what the website's pages read: counts, landing pages, sitemap, llms.txt
src/cli/        discover, refresh, sites, coverage, smoke, eval, admin
app/            the website and the /mcp and /api/search routes (Next.js)
components/     the website's components: the three search views, landing pages
lib/            the website's data layer, formatting, structured data
db/             web-login.sql: the website's read-only database login
test/           unit tests on recorded answers, plus the MCP tools end to end
```
