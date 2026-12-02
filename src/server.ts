import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ADAPTERS, jobFromUrl, parseJobId, type JobRef } from "./ats/index.ts";
import { VERSION } from "./config.ts";
import { probe } from "./discover.ts";
import { EMPLOYMENT_TYPES, LEVELS, SEARCH_ROLES, SKILL_ALIASES, SKILL_NAMES, UMBRELLA } from "./extract.ts";
import { formFlags } from "./form-flags.ts";
import type { Http } from "./http.ts";
import { CITY_NAMES } from "./india.ts";
import { DEFAULT_POSTED_WITHIN_DAYS } from "./search.ts";
import { KEEP_DAYS, type Store } from "./store.ts";
import { companyName } from "./text.ts";
import { ATS_IDS } from "./types.ts";

export interface Deps {
  store: Store;
  http: Http;
}

const ok = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v) }] });
const fail = (m: string) => ({ content: [{ type: "text" as const, text: `ERROR: ${m}` }], isError: true });
const guard = async (fn: () => unknown) => {
  try {
    return ok(await fn());
  } catch (e) {
    return fail((e as Error).message);
  }
};

const INSTRUCTIONS = `Jobs located in India, posted in the last ${KEEP_DAYS} days, read straight from employers' own careers
boards (${ATS_IDS.join(", ")}). Every job links to the employer's real application form.
Start with search_jobs: turn what the person asks into its filters (role, skills, level, experience, city, remote,
employment type) rather than packing everything into query words. Each result is a strong or a partial match, with
why; say how many are strong ("these 3 match closely, these 7 are related"). get_job gives the full posting, the job's
own text apart from the company's boilerplate; get_application_form lists what the form will ask before anyone opens
it. Job boards that forbid automated reading (Naukri, LinkedIn, Indeed and the like) are not sources, so a job only
posted there is not here.`;

const software = UMBRELLA.software!;
const ROLE_HELP = `Role tags, worked out from the title (a job can have several; one no rule recognises has none). One role or several.
"software" covers ${software.strong.join(", ")} as strong matches and ${software.partial.join(", ")} as partial ones;
near roles count as partial matches (full-stack for a backend search). Names: ${SEARCH_ROLES.join(", ")}.`;
const SKILL_HELP = `Skills the job names, from a fixed list; any of them matches. One in the title or under the posting's
requirements counts fully, one only mentioned or nice-to-have counts half. Synonyms work (${Object.entries(SKILL_ALIASES)
  .slice(0, 6)
  .map(([a, b]) => `${a} → ${b}`)
  .join(", ")}); a name not on the list is searched as words. List: ${SKILL_NAMES.join(", ")}.`;

const READ = { readOnlyHint: true, openWorldHint: true } as const;

export function buildServer({ store, http }: Deps): McpServer {
  const server = new McpServer({ name: "openroles-india", version: VERSION }, { instructions: INSTRUCTIONS });

  const refOf = (a: { id?: string; url?: string }): JobRef => {
    if (a.id) return parseJobId(a.id);
    if (a.url) {
      const ref = jobFromUrl(a.url);
      if (!ref) throw new Error(`not a careers link this server reads: ${a.url}. Supported: ${ATS_IDS.join(", ")}.`);
      return ref;
    }
    throw new Error("give id or url");
  };
  const idOf = (r: JobRef) => `${r.ats}:${r.slug}:${r.jobId}`;
  const notEmpty = async () => {
    if ((await store.status()).open_jobs === 0) throw new Error("the index is empty: run `npm run refresh` (or start the server with --refresh-every) first");
  };

  const roleEnum = z.enum(SEARCH_ROLES as [string, ...string[]]);
  const levelEnum = z.enum(LEVELS);
  server.registerTool(
    "search_jobs",
    {
      title: "Search jobs in India",
      description: `Search jobs located in India, posted in the last ${DEFAULT_POSTED_WITHIN_DAYS} days unless asked otherwise, from employers' own careers boards. Every filter and word counts towards the ranking; each result is a strong or partial match with why, strong ones first. Repeats of one opening (the same job posted for several cities) come back once, with all their cities and the count in openings. A city search with few strong matches also says where else the same search matches strongly (similar_in_other_cities). Call get_job for the full posting.`,
      inputSchema: {
        query: z
          .string()
          .max(200)
          .optional()
          .describe(
            'Words matched in the job\'s own text (company boilerplate is not searched); they count most in the title, then skills, then requirements, then the rest. A job matching more of them ranks higher. "Quoted phrases" work.',
          ),
        role: z.union([roleEnum, z.array(roleEnum).max(10)]).optional().describe(ROLE_HELP),
        skills: z.array(z.string().max(40)).max(15).optional().describe(SKILL_HELP),
        level: z
          .union([levelEnum, z.array(levelEnum)])
          .optional()
          .describe("Seniority from the title, else from the years asked, else the board's own field. Stated years must fit too: an entry-level title asking 3+ years is not entry level."),
        max_experience_years: z
          .number()
          .int()
          .min(0)
          .max(30)
          .optional()
          .describe(
            "The person's years of experience. A job whose stated minimum is within it is a strong match, one year over a partial one; a job stating none is judged by its level. Internships are left out from 1 year up.",
          ),
        employment_type: z.enum(EMPLOYMENT_TYPES).optional().describe("From the title and the board's field."),
        city: z.string().max(60).optional().describe(`An Indian city. Old and alternative names work (Bangalore, Gurgaon, Bombay). Known: ${CITY_NAMES.slice(0, 12).join(", ")}…`),
        remote: z.boolean().optional().describe("true: only remote jobs; false: only jobs that are not remote. From the board's workplace field, else the title and location."),
        company: z.string().max(100).optional().describe("Part of the employer's name."),
        ats: z.enum(ATS_IDS).optional().describe("Only jobs from one applicant tracking system."),
        posted_within_days: z
          .number()
          .int()
          .min(1)
          .max(KEEP_DAYS)
          .optional()
          .describe(`By the employer's first-published date; where a board gives none, by when this index first saw the job. Default ${DEFAULT_POSTED_WITHIN_DAYS}; the index keeps ${KEEP_DAYS}.`),
        include_closed: z.boolean().default(false),
        sort: z.enum(["relevance", "newest"]).optional().describe("Default: relevance when anything but place and date narrows the search, else newest."),
        limit: z.number().int().min(1).max(50).default(20),
        offset: z.number().int().min(0).max(350).default(0),
      },
      annotations: READ,
    },
    async (a) =>
      guard(async () => {
        await notEmpty();
        return store.search(a);
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a job",
      description:
        'One job in full: the job\'s own text (text) apart from its company\'s boilerplate (company_text: the "About us", benefits and notices it repeats across postings), with location, workplace, level, experience, roles, required / nice-to-have / mentioned skills, pay where stated, and the apply link. Takes a job id from search_jobs, or a careers link from a supported ATS (also jobs not yet in the index). With check_live it re-reads the employer\'s board to confirm the job is still open.',
      inputSchema: {
        id: z.string().max(300).optional().describe("A job id from search_jobs, e.g. greenhouse:databricks:7654321."),
        url: z.string().max(500).optional().describe("Or a careers link, e.g. https://jobs.lever.co/cred/<id>."),
        check_live: z.boolean().default(false).describe("Re-read the board now (one request to the employer's ATS)."),
      },
      annotations: READ,
    },
    async (a) =>
      guard(async () => {
        const ref = refOf(a);
        const stored = await store.job(idOf(ref));
        // A SmartRecruiters job whose description was never fetched is read live, so it comes back whole.
        if (stored && !a.check_live && (stored.text || stored.company_text)) return { source: "index", open: stored.closed_at === null, job: stored };
        const live = await ADAPTERS[ref.ats].get(ref.slug, ref.jobId, http);
        const now = store.now();
        if (!live) {
          if (stored) await store.closeJob(stored.id, now);
          return stored
            ? { source: "live", open: false, note: "no longer listed in India on the employer's board", job: { ...stored, closed_at: stored.closed_at ?? now.toISOString() } }
            : { source: "live", open: false, note: "not found: closed, never existed, or not located in India" };
        }
        const job = { ...live, company: stored?.company || companyName(live.company || ref.slug) };
        if (stored) await store.saveJob(job, now);
        const seen = stored ? { first_seen: stored.first_seen, last_seen: now.toISOString(), closed_at: null } : undefined;
        return { source: "live", open: true, in_index: !!stored, job: await store.view(job, seen) };
      }),
  );

  server.registerTool(
    "get_application_form",
    {
      title: "Read an application form",
      description:
        "The questions a job's application form asks, read live: label, required or not, type, options. Flags the ones that can rule a candidate out or need a decision (residency, work authorization, language, compensation, notice period, declarations, background checks, recorded interviews). Greenhouse, Lever, Ashby and Recruitee publish their forms; SmartRecruiters and Workable do not.",
      inputSchema: {
        id: z.string().max(300).optional().describe("A job id from search_jobs."),
        url: z.string().max(500).optional().describe("Or a careers link from a supported ATS."),
      },
      annotations: READ,
    },
    async (a) =>
      guard(async () => {
        const ref = refOf(a);
        const adapter = ADAPTERS[ref.ats];
        const apply_url = (await store.job(idOf(ref)))?.apply_url ?? null;
        if (!adapter.form) return { supported: false, ats: ref.ats, apply_url, note: `${ref.ats} does not publish its application questions; open apply_url to see them.` };
        const questions = await adapter.form(ref.slug, ref.jobId, http);
        if (!questions) throw new Error("job not found on the employer's board (closed or never existed)");
        return { supported: true, ats: ref.ats, apply_url, required: questions.filter((q) => q.required).length, questions, flags: formFlags(questions) };
      }),
  );

  server.registerTool(
    "new_jobs_since",
    {
      title: "New and closed jobs since a date",
      description: `Jobs this index first saw since a date, and jobs that closed since then: for alerts, digests and dashboards. Narrow it like a search (every query word must appear). The index keeps ${KEEP_DAYS} days.`,
      inputSchema: {
        since: z.string().max(40).describe("A date or time, e.g. 2026-11-20 or 2026-11-20T09:00:00Z."),
        query: z.string().max(200).optional(),
        city: z.string().max(60).optional(),
        company: z.string().max(100).optional(),
        remote: z.boolean().optional(),
        limit: z.number().int().min(1).max(100).default(50),
      },
      annotations: READ,
    },
    async ({ since, ...f }) =>
      guard(async () => {
        await notEmpty();
        const t = new Date(since);
        if (Number.isNaN(t.getTime())) throw new Error(`not a date: ${since}`);
        return { since: t.toISOString(), ...(await store.since(t.toISOString(), f)) };
      }),
  );

  server.registerTool(
    "find_company",
    {
      title: "Find a company's careers board",
      description:
        "Which ATS an employer uses, under what board name, and how many of its jobs are in India. Looks in the index first; with live (the default) it then tries the name on every supported ATS, which takes a few seconds.",
      inputSchema: {
        name: z.string().min(2).max(100).describe("The employer's name, e.g. Razorpay."),
        live: z.boolean().default(true),
      },
      annotations: READ,
    },
    async ({ name, live }) =>
      guard(async () => {
        const indexed = (await store.boardsNamed(name)).map((c) => ({ ...c, careers_url: ADAPTERS[c.ats].boardUrl(c.slug) }));
        if (indexed.length || !live) return { in_index: indexed.length > 0, boards: indexed };
        const found = await probe(name, http);
        return {
          in_index: false,
          boards: found,
          note: found.length
            ? "Found live; not in the index yet, so search_jobs does not return these jobs until the board is added to data/companies.json."
            : "No board under this name on any supported ATS. The employer may use another system (Workday, Keka, Zoho Recruit, its own site), or a different board name.",
        };
      }),
  );

  server.registerTool(
    "list_companies",
    {
      title: "List companies",
      description: "Employers in the index with their open India jobs, most first. Filter by name, city or ATS.",
      inputSchema: {
        query: z.string().max(100).optional().describe("Part of the name."),
        city: z.string().max(60).optional().describe("Only count jobs in this city."),
        ats: z.enum(ATS_IDS).optional(),
        min_open_jobs: z.number().int().min(0).default(1),
        limit: z.number().int().min(1).max(200).default(50),
        offset: z.number().int().min(0).default(0),
      },
      annotations: READ,
    },
    async (a) => guard(() => store.companies(a)),
  );

  server.registerTool(
    "index_status",
    {
      title: "Index status",
      description: "How much the index covers and how fresh it is: companies, open jobs, jobs per ATS and city, last refresh.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => guard(async () => ({ ...(await store.status()), top_cities: await store.cityCounts(10), sources: ATS_IDS })),
  );

  return server;
}
