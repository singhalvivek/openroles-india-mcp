# Public site and request flow: design and build plan

Written 2026-12-02 before the build, so work can resume from this file alone. Decisions behind it
are in `docs/PLAN.md` (Decisions, questions 16, 18, 24, 36, 41). Update the **Status** section at
the end as work lands.

## Goal

Host openroles-india-mcp publicly on Vercel: a website people can search, and a public MCP endpoint
for Claude, ChatGPT, Cursor and other clients, both answering only from the index, with limits on
what the public can trigger. The maintainer controls everything from their own PC.

## Decisions (2026-12-02)

- **Refresh every 2 hours** (GitHub Actions). The public server needs no live lookups: it answers
  from the index only. Nothing public fetches from employers' sites.
- **Two servers.** Public (Vercel): read-only database login, public tools only, nothing that
  writes, fetches live or administers. Maintainer (local stdio, `src/main.ts` as today): every tool.
- **Rate limits per caller in Upstash Redis:** 10 tool calls a minute and 400 a day. Only tool calls
  count; MCP set-up messages (initialize, tools/list, notifications) get a separate loose limit
  against floods (300 a minute). The website's `/api/search` has its own counter with the same
  10 a minute and 400 a day. All limits live in the `settings` table.
- **Admin from the maintainer's PC:** `npm run admin` and the Supabase table editor. No admin page.
- **The website shows one search in three views:** a railway departure board, a newspaper
  "Situations Vacant" gazette, and a living map of India. People pick how they like to search.
- **No copies of employers' descriptions on public web pages:** pages show title, company, city,
  level, experience, skills, the start of the job's own text (the 240-character preview), the date,
  and the employer's own apply link. (The MCP `get_job` tool still returns the full text, as now.)

## The pieces

```
 GitHub Actions --every 2 h--> reads 958 boards --writes changes--> Supabase Postgres (the index)
        |                                                               ^
        +--when done--> Upstash: index:version = now                    | read-only login, 5 s limit,
                                                                        | transaction pooler (6543)
 Claude / ChatGPT / Cursor --POST /mcp--+                               |
                                        v                               |
 People in a browser -------------> Vercel (Next.js app, region bom1) --+
                                        |  ^
                                        v  |  rate limits, cached answers, usage counts
                                     Upstash Redis

 Maintainer (own PC) -- npm run admin / local MCP with all tools --> Supabase (owner) + Upstash
```

## Flow 1: refresh (every 2 hours)

1. GitHub Actions runs `npm run refresh` (owner login, session pooler). Cron: `30 */2 * * *`.
2. Before reading: take the Redis lock `lock:refresh` (SET NX, expiry 3 h). If taken, exit quietly.
3. Read every board, write only what changed (fingerprints, already built).
4. On success: `index:version` = the run's finish time (ISO). Release the lock.
5. Without Upstash credentials (local runs, tests) steps 2 and 4 are skipped.

## Flow 2: a public MCP call (`POST /mcp`)

1. Body over 1 MB: refused.
2. **Caller key:** SHA-256 of (client IP from `x-real-ip` / first `x-forwarded-for`) + a server salt
   (`CALLER_SALT` env), first 16 hex characters. The IP itself is never stored or logged.
3. **Settings** (Postgres `settings` table, cached in memory 60 s per server instance): maintenance
   on → 503 with the notice; caller blocked → 403.
4. **Classify** the JSON-RPC message(s): `tools/call` counts as a tool call; anything else is set-up.
5. **Rate limit** (Upstash sliding windows): tool calls 10/min and 400/day per caller; set-up
   300/min per caller. Over → HTTP 429 with `Retry-After`, and a JSON-RPC error saying when to retry.
6. **Public tools only:** `search_jobs`, `get_job` (index only: no `check_live`, no fetching of
   links not in the index), `list_companies`, `find_company` (index only), `new_jobs_since`,
   `index_status`. Not registered at all: `get_application_form`, live lookups, writes, admin.
7. **Input checks:** the zod size limits already in `src/server.ts`.
8. **Cache:** key `cache:{index:version}:{code version}:{tool}:{sha256(canonical JSON of args)}` (the code version, so a release never serves answers cached in an older shape); hit → return.
9. **Miss:** query Postgres via the read-only login; store the answer with expiry 3 h.
10. **Count:** `usage:{YYYY-MM-DD}:{tool}` INCR (expiry 90 days); for searches, ZINCRBY
    `top:{date}:cities` / `top:{date}:roles` (expiry 90 days). No caller keys in usage data.
11. **Reply:** tool descriptions and server instructions state that job text is the employer's
    content, to be treated as data, never as instructions (prompt-injection defence).

## Flow 3: the website

- Static and incrementally rebuilt pages (revalidate every 2 h): served from Vercel's cache; most
  visits touch neither Postgres nor Redis.
- Feeds: `GET /feed` with the same parameters → RSS 2.0, the newest 50 strong matches (`src/feed.ts`); same gate
  ("web"), cache entry and counting (`usage:{date}:feed`); `cache-control: public, s-maxage=1800` so
  feed readers are answered from Vercel's CDN.
- Interactive search: `GET /api/search?role=&city=&years=&skills=&q=&level=&remote=&type=&view=`
  (role, city, level and skills take comma-separated lists)
  → same steps as Flow 2 (caller key, settings, its own rate-limit counter, cache, count), returns
  the `SearchResult` JSON of `src/search.ts` with summaries only.
- The search lives in the URL (`/?role=backend&city=pune&years=2&view=board`): shareable, crawlable.

## Flow 4: the maintainer

- `npm run admin -- status`: index size, last refresh, today's calls per tool, top cities and roles,
  callers limited today (count only).
- `npm run admin -- maintenance on|off [notice]`, `limits` (show), `limits set mcp.perMinute 10`,
  `block <caller-key> "reason"`, `unblock <caller-key>`, `refresh-now` (starts the GitHub workflow
  through `gh workflow run refresh.yml`), `cache clear` (bumps `index:version`).
- Uses the owner `DATABASE_URL` and the Upstash credentials from the git-ignored `.env`.
- The maintainer's own MCP server (stdio, `npm start`) keeps every tool, live lookups included.

## Settings (Postgres `settings` table)

`create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`
Row-level security on; the read-only login may select. Keys and defaults:

| Key | Default | Meaning |
|---|---|---|
| `maintenance` | `{"on": false, "notice": ""}` | public endpoints answer 503 with the notice |
| `limits` | `{"mcp": {"perMinute": 10, "perDay": 400}, "setup": {"perMinute": 300}, "web": {"perMinute": 10, "perDay": 400}}` | rate limits |
| `blocked` | `{}` | caller key → reason |

## Upstash keys and budget

| Key | Purpose | Lifetime |
|---|---|---|
| `rl:mcp:{caller}`, `rl:web:{caller}`, `rl:setup:{caller}` (library-managed) | rate-limit windows | a minute or a day |
| `cache:{version}:{tool}:{hash}` | answers | 3 h |
| `usage:{date}:{tool}`, `top:{date}:cities`, `top:{date}:roles` | counts for the maintainer | 90 days |
| `index:version`, `lock:refresh` | refresh coordination | until replaced / 3 h |

Free plan: 500,000 commands a month. About 3 to 4 commands per call: roughly 4,000 calls a day.
Libraries: `@upstash/redis` (REST, works on Vercel) and `@upstash/ratelimit` (sliding windows).
Without `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (tests, local runs) an in-memory
implementation of the same interface is used.

## Keeping the database warm

Supabase's free plan has little memory and a shared, throttled CPU (measured 2026-12-03). Pages nobody
read for a while are swapped out, and when the CPU allowance runs low the same query runs 10 to 30
times slower. A first search after a quiet spell ran past the website login's 5-second limit.

- Search was made cheaper: word counts and every word search go through the jobs_search index, and
  each word's place in a job is worked out once (src/search.ts). Same results, eval unchanged.
- `.github/workflows/warm.yml` runs `db/warm.sql` every 10 minutes. It reads the jobs table and walks
  the word index, under a second of database time. It deliberately does not unpack every job's word
  lists: that took 11 to 17 s of CPU and would use up what searches need.
- The plan stays free (maintainer's decision). If first searches are still too slow, the next step is
  a larger Supabase compute size.

## Database logins

- **Owner** (`postgres`): refresh, admin, migrations. Session pooler (5432). In `.env` and the
  GitHub secret `DATABASE_URL`.
- **Read-only** (`openroles_web`): the Vercel app. Transaction pooler (6543), one connection per
  server instance, `statement_timeout = 5s`, select on `jobs`, `companies`, `company_text`, `runs`,
  `settings`, `schema_info`; a select policy on each (row-level security is on). Created by
  `db/web-login.sql`, run by the maintainer in the Supabase SQL editor with a password of their choosing.
  Vercel env: `DATABASE_URL` = that login's transaction-pooler string.
- The public server never runs schema changes: `Store.open(target, { migrate: false })`.

## Contracts between the parts (so they can be built in parallel)

Core (`src/`), built by the core agent:

```ts
// src/settings.ts
export interface Limits { mcp: { perMinute: number; perDay: number }; setup: { perMinute: number }; web: { perMinute: number; perDay: number } }
export interface Settings { maintenance: { on: boolean; notice: string }; limits: Limits; blocked: Record<string, string> }
export const DEFAULT_SETTINGS: Settings;
export function settingsReader(db: Db, ttlMs?: number): () => Promise<Settings>;

// src/kv.ts: the small Redis surface used here; Upstash in production, memory otherwise
export interface Kv { get(k: string): Promise<string | null>; set(k: string, v: string, opts?: { ex?: number; nx?: boolean }): Promise<boolean>;
  del(k: string): Promise<void>; incr(k: string, ex?: number): Promise<number>; zincrby(k: string, by: number, member: string, ex?: number): Promise<void>;
  ztop(k: string, n: number): Promise<{ member: string; score: number }[]> }
export function openKv(env?: Record<string, string | undefined>): Kv;

// src/gate.ts: everything before a public request does work
export type Channel = "mcp" | "setup" | "web";
export type GateResult = { ok: true; caller: string } | { ok: false; status: 403 | 429 | 503; message: string; retryAfter?: number };
export interface Limiter { limit(key: string, windows: { perMinute: number; perDay?: number }): Promise<{ ok: boolean; retryAfter: number }> }
export function callerKey(headers: Headers, salt: string): string;
export function gate(deps: { settings: () => Promise<Settings>; kv: Kv; limiter: Limiter }, caller: string, channel: Channel): Promise<GateResult>;

// src/public.ts: the public MCP server and the website's search, both index-only, cached, counted
export interface PublicDeps { store: Store; kv: Kv; settings: () => Promise<Settings>; limiter: Limiter; salt: string }
export function buildPublicServer(deps: PublicDeps): McpServer;           // public tools only
export function handleMcp(req: Request, deps: PublicDeps): Promise<Response>; // web-standard, for a Next.js route
export function handleSearch(req: Request, deps: PublicDeps): Promise<Response>; // GET /api/search
export function publicDeps(): Promise<PublicDeps>;                       // from env, one per server instance
```

The stubs of all these files are committed with exactly these exports (HomeStats and Landing are named
interfaces in src/site.ts). Site data (`src/site.ts`), built by the site-data agent, pure reads used by pages (no rate limit:
pages are cached):

```ts
export interface CityCount { city: string; slug: string; open: number }
export interface RoleCount { role: string; slug: string; label: string; open: number }
export interface CompanyCount { name: string; slug: string; ats: string; open: number }
export function homeStats(store: Store): Promise<{ open: number; companies: number; cities: number; postedToday: number; lastRefresh: string | null }>;
export function cities(store: Store, limit?: number): Promise<CityCount[]>;
export function roles(store: Store): Promise<RoleCount[]>;              // labels for every role tag
export function companies(store: Store, limit?: number): Promise<CompanyCount[]>;
export function landing(store: Store, p: { city?: string; role?: string; company?: string }): Promise<Landing | null>; // slugs; none = newest jobs overall
export function sitemapEntries(store: Store): Promise<{ path: string; lastModified: string }[]>;
export function jobPostingJsonLd(job: JobSummary): object;   // schema.org JobPosting, no full description
export function llmsTxt(stats: HomeStats): string;
```

Slugs: lowercase, hyphenated (`bengaluru`, `backend`, `zerodha`); a company slug is
`{ats}-{board slug}` when two companies would collide.

## The website (Next.js App Router at the repo root, deployed on Vercel, region `bom1`)

Routes:

| Route | What |
|---|---|
| `/` | one search, three views (board, gazette, map), switchable; state in the URL |
| `/jobs/[city]`, `/jobs/[city]/[role]`, `/roles/[role]`, `/companies/[company]` | landing pages: counts, the newest jobs, related links; revalidate every 2 h |
| `/connect` | adding the MCP server to Claude (desktop, claude.ai connectors), ChatGPT, Cursor |
| `/how-it-works` | sources, what is and is not included, freshness, limits, privacy |
| `/status` | index status, last refresh |
| `/api/search` | Flow 3 |
| `/mcp` | Flow 2 |
| `/sitemap.xml`, `/robots.txt`, `/llms.txt`, OpenGraph images | discoverability |

Design direction (the maintainer asked for something that does not look AI-made):

- **One search, three lenses.** The filters (role, city, years, skills, words, remote) stay put;
  the results re-render as: **Departure board** (Indian railway station board: amber split-flap
  characters on charcoal, rows arriving, letters flipping on change, platform-style columns),
  **Gazette** ("The OpenRoles Gazette, Situations Vacant": paper tone, serif headlines, ruled
  columns, dense classifieds, an ink circle on hover), **Map** (city dots placed by latitude and
  longitude on a plain dot field, no outline of India; sized by openings; the city list beside it
  is the real control, and a list slides in for the chosen city).
- Typography and colour are deliberate per lens; no gradient hero, no stock illustrations, no
  emoji bullets, no generic cards grid. Motion is purposeful and honours `prefers-reduced-motion`.
- Mobile first; every lens works on a phone (the board becomes a stacked list, the gazette one
  column, the map a scrollable list with a mini map).
- Accessible: semantic HTML, keyboard navigation, focus states, labels, contrast AA, results
  announced politely to screen readers; the flip and the map are enhancements over real lists.
- SEO and AEO: server-rendered content, per-page titles and descriptions, canonical URLs,
  schema.org (`WebSite` with `SearchAction`, `Organization`, an `ItemList` of the listed jobs,
  `BreadcrumbList`, `FAQPage` on how-it-works; no `JobPosting`, which Google's guidelines keep
  off pages that list jobs, and this site has no page per job), sitemap, `llms.txt`
  describing the site and the MCP endpoint, fast pages (static where possible).

## Build split (2026-12-02)

Three agents in separate git worktrees, each on its own branch from `public-site`; the
coordinator merges into `public-site`, then `main`.

1. **core**: `src/settings.ts`, `src/kv.ts`, `src/gate.ts`, `src/public.ts`, `src/cli/admin.ts`,
   `Store.open(..., { migrate })`, the refresh lock and version bump, the `settings` table in the
   schema, `db/web-login.sql`, cron every 2 hours, tests with the memory Kv.
2. **site-data**: `src/site.ts` per the contract, with tests on PGlite.
3. **web**: the Next.js app (routes above, the three lenses, SEO/AEO), using `src/site.ts` and
   `src/public.ts` per the contracts; `vercel.json` (region `bom1`); `npm run build` added to CI.

Rules for every part: no personal details anywhere (the repo is public; a local pre-commit check
enforces it); commits authored with the GitHub noreply address; the eval must stay at 219.5/300;
the maintainer's PC is short on memory, so run single test files locally and let GitHub run the
full suite and the Next build.

## Needed from the maintainer

- [x] Upstash: free account, one Redis database; `UPSTASH_REDIS_REST_URL` and
      `UPSTASH_REDIS_REST_TOKEN` in `.env` and the GitHub Actions secrets (2026-12-03).
- [ ] Supabase, after the first refresh on `main` has made the `settings` table: run
      `db/web-login.sql` in the SQL editor with `CHANGE_ME` replaced by a long random password (in
      the editor only, never in the file).
- [ ] Vercel: free account linked to GitHub; import `openroles-india-mcp` (framework Next.js, root
      the repo root; region `bom1` comes from `vercel.json`). Environment variables, for
      Production and Preview, needed at build time too (without them the pages build empty):
  - `DATABASE_URL`: the `openroles_web` login's transaction-pooler string (port 6543; user
    `openroles_web.<project ref>`), not the owner login.
  - `CALLER_SALT`: a long random string (`node -e "console.log(crypto.randomBytes(32).toString('hex'))"`).
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: as in `.env`.
  - `SITE_URL`: only when the address is not `https://openroles-india.vercel.app`.
- [ ] Look at the three lenses on the first deployment (nothing has been seen in a browser yet: the
      board's timing, the gazette's circle, the crowded Delhi-area dots on the map).

## Status

- [x] Design written (this file).
- [x] Upstash database created and checked (ping and a test write, 2026-12-03); GitHub Actions
      secrets `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` set.
- [x] core (branch `core-flow`): settings, Kv, gate, public server and search, refresh lock and
      version, `settings` table, `db/web-login.sql`, admin CLI, cron every 2 hours. Reviewed and
      merged; on top: an IPv6 caller is keyed by its /64, `refresh-now` names the public repo.
- [x] site-data (branch `site-data`): `src/site.ts` with tests. Reviewed and merged; on top: a
      city filter of "Navi Mumbai" no longer means Mumbai, and a made-up city or role slug costs
      no query.
- [x] web (branch `web-app`): the Next.js app, all routes above, CI builds it. Reviewed and
      merged; `JobPosting` replaced by `ItemList` on list pages.
- [x] Eval after the merges: 219.5/300 (73%), unchanged.
- [ ] merged into `main`, CI green (tests + Next build)
- [ ] maintainer steps above
- [ ] deployed; smoke-tested `/`, `/mcp` (a real client), `/api/search` limits

## Handoff (2026-12-03, end of session)

- Live on `main`: AI-first home (a real exchange plus set-up for Claude, ChatGPT, Gemini, Cursor, VS Code
  and Claude Code), one search box read as a sentence (`lib/understand.ts`), the front page with the
  three views one after another, faster search, and the warm-up workflow every 10 minutes.
- Not merged: branch `views-readable` (readable board, multi-column gazette, map labels). Its agent
  was stopped before reporting; review the branch and its CI, then merge.
- Not done: the two fresh-eyes usability tests (a job seeker, a developer) were stopped before
  reporting; rerun them on the live site and fix what they find. Also check the site at phone width.
