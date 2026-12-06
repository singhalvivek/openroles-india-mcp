import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ShapeOutput, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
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
import { ATS_IDS, BOARD_ATS_IDS } from "./types.ts";

export interface Deps {
  store: Store;
  http: Http;
}

/** A mistake in what the caller asked. Its message is safe to show anyone; the public server hides every other error. */
export class CallerError extends Error {}

/**
 * One tool as a server registers it: what it is (name, description, input schema) and the work it
 * does on input the schema has checked. The maintainer's server registers every tool; the public
 * one (src/public.ts) only those that answer from the index, with its own caching and errors.
 */
export interface ToolDef<S extends ZodRawShapeCompat = ZodRawShapeCompat> {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  annotations: ToolAnnotations;
  run: (a: ShapeOutput<S>) => Promise<unknown>;
}
const tool = <S extends ZodRawShapeCompat>(t: ToolDef<S>): ToolDef<S> => t;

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
boards (${BOARD_ATS_IDS.join(", ")}). Every job links to the employer's real application form.
Start with search_jobs: turn what the person asks into its filters (role, skills, level, experience, city, remote,
employment type) rather than packing everything into query words. Several cities go in one call as a list; with no
city it searches all of India. Each result is a strong or a partial match, with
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

const roleEnum = z.enum(SEARCH_ROLES as [string, ...string[]]);
const levelEnum = z.enum(LEVELS);
/** One city or a list of them, for every tool that narrows by place. */
const CITY = z.union([z.string().max(60), z.array(z.string().max(60)).min(1).max(10)]).optional();
const CITY_HELP = `One Indian city, or a list of up to 10 for jobs in any of them (["Gurugram", "Bengaluru", "Hyderabad"]). Old and alternative names work (Bangalore, Gurgaon, Bombay). Known: ${CITY_NAMES.slice(0, 12).join(", ")}…`;
/** search_jobs' input. The website's search (src/public.ts) checks its parameters against it too, so both have the same limits. */
export const SEARCH_INPUT = {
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
  min_experience_years: z
    .number()
    .int()
    .min(0)
    .max(30)
    .optional()
    .describe(
      "Only when the person rules out jobs below them (\"2+ years, no fresher roles\"): entry-level jobs, internships and jobs asking at most fewer years become partial matches, listed after the close ones. Leave it out for \"up to N years\", which welcomes entry-level jobs.",
    ),
  employment_type: z.enum(EMPLOYMENT_TYPES).optional().describe("From the title and the board's field."),
  city: CITY.describe(`${CITY_HELP} Leave it out to search all of India.`),
  remote: z.boolean().optional().describe("true: only remote jobs; false: only jobs that are not remote. From the board's workplace field, else the title and location."),
  walk_in: z
    .boolean()
    .optional()
    .describe(
      "true: only walk-in drives (go to the office on the stated days, no application first) whose days are still ahead or not stated; false: no walk-in drives. Every result says walk_in: its days, and passed when the last one is behind us.",
    ),
  company: z.string().max(100).optional().describe("Part of the employer's name."),
  ats: z.enum(ATS_IDS).optional().describe('Only jobs from one applicant tracking system ("site": employers\' own career sites).'),
  posted_within_days: z
    .number()
    .int()
    .min(1)
    .max(KEEP_DAYS)
    .optional()
    .describe(`By the employer's first-published date; where a board gives none, by when this index first saw the job. Default ${DEFAULT_POSTED_WITHIN_DAYS}; the index keeps ${KEEP_DAYS}.`),
  include_closed: z.boolean().default(false),
  strong_only: z.boolean().optional().describe("Only strong (close) matches, leaving out the partial ones (near roles, some words or skills only). For alerts and lists sorted newest."),
  sort: z.enum(["relevance", "newest"]).optional().describe("Default: relevance when anything but place and date narrows the search, else newest."),
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).max(350).default(0),
};

/** The job a get_job or get_application_form call names. Only parses: nothing is fetched. */
const refOf = (a: { id?: string; url?: string }): JobRef => {
  if (a.id) {
    try {
      return parseJobId(a.id);
    } catch (e) {
      throw new CallerError((e as Error).message);
    }
  }
  if (a.url) {
    const ref = jobFromUrl(a.url);
    // Career sites' links are not recognised: their jobs are found by id, from search_jobs.
    if (!ref) throw new CallerError(`not a careers link this server reads: ${a.url}. Supported: ${BOARD_ATS_IDS.join(", ")}.`);
    return ref;
  }
  throw new CallerError("give id or url");
};
const idOf = (r: JobRef) => `${r.ats}:${r.slug}:${r.jobId}`;

/** Most jobs one get_job call reads: one call instead of one per job, under the per-minute limit. */
const MAX_IDS = 10;
/**
 * One job (id or url), or several (ids): each answered by one(ref); with ids, the answers in the
 * order asked, a mistaken id answered with its error in place of failing the rest. With
 * liveErrors (the maintainer's live reads), so is an employer's board that fails; other errors
 * fail the call, so the public server can hide them.
 */
async function eachJob<T>(a: { id?: string; ids?: string[]; url?: string }, one: (ref: JobRef) => Promise<T>, liveErrors = false) {
  if (!a.ids?.length) {
    if (!a.id && !a.url) throw new CallerError("give id, ids or url");
    return one(refOf(a));
  }
  const ids = [...new Set(a.ids.map((i) => i.trim()).filter(Boolean))];
  return {
    jobs: await Promise.all(
      ids.map(async (id) => {
        try {
          return { id, ...(await one(refOf({ id }))) };
        } catch (e) {
          if (e instanceof CallerError || liveErrors) return { id, error: (e as Error).message };
          throw e;
        }
      }),
    ),
  };
}
const notEmpty = async (store: Store) => {
  if (!(await store.hasOpenJobs())) throw new Error("the index is empty: run `npm run refresh` (or start the server with --refresh-every) first");
};

export const searchJobs = (store: Store) =>
  tool({
    name: "search_jobs",
    title: "Search jobs in India",
    description: `Search jobs located in India, posted in the last ${DEFAULT_POSTED_WITHIN_DAYS} days unless asked otherwise, from employers' own careers boards. Every filter and word counts towards the ranking; each result is a strong or partial match with why, strong ones first. Repeats of one opening (the same job posted for several cities) come back once, with all their cities and the count in openings. Leave city out to search all of India, or give several cities in one call. A city search with few strong matches also says where else the same search matches strongly (similar_in_other_cities). Call get_job for the full posting.`,
    inputSchema: SEARCH_INPUT,
    annotations: READ,
    run: async (a) => {
      await notEmpty(store);
      return store.search(a);
    },
  });

const JOB_REF = {
  id: z.string().max(300).optional().describe("A job id from search_jobs, e.g. greenhouse:databricks:7654321."),
  ids: z
    .array(z.string().max(300))
    .min(1)
    .max(MAX_IDS)
    .optional()
    .describe(`Or several job ids, up to ${MAX_IDS}: one call reads them all (answer: jobs, in the order asked).`),
  url: z.string().max(500).optional().describe("Or a careers link, e.g. https://jobs.lever.co/cred/<id>."),
};
const GET_JOB =
  'One job in full: the job\'s own text (text) apart from its company\'s boilerplate (company_text: the "About us", benefits and notices it repeats across postings), with location, workplace, level, experience, roles, required / nice-to-have / mentioned skills, pay where stated, and the apply link.';

/** get_job for the maintainer: links not in the index and check_live read the employer's board. */
const getJob = ({ store, http }: Deps) =>
  tool({
    name: "get_job",
    title: "Get a job",
    description: `${GET_JOB} Takes a job id from search_jobs, or a careers link from a supported ATS (also jobs not yet in the index). With check_live it re-reads the employer's board to confirm the job is still open.`,
    inputSchema: { ...JOB_REF, check_live: z.boolean().default(false).describe("Re-read the board now (one request to the employer's ATS).") },
    annotations: READ,
    run: (a) =>
      eachJob(a, async (ref) => {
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
      }, true),
  });

/** get_job from the index alone: a link is only parsed into the id it names, never fetched. */
const getJobFromIndex = (store: Store) =>
  tool({
    name: "get_job",
    title: "Get a job",
    description: `${GET_JOB} Takes a job id from search_jobs, or a careers link from a supported ATS for a job in the index. Answered from the index, refreshed every few hours: open is as of the employer's board at the last refresh.`,
    inputSchema: JOB_REF,
    annotations: READ,
    run: (a) =>
      eachJob(a, async (ref) => {
        const stored = await store.job(idOf(ref));
        if (!stored)
          return {
            source: "index",
            found: false,
            note: `not in the index: not seen on its employer's board in the last ${KEEP_DAYS} days, not located in India, or from an employer this server does not read`,
          };
        return { source: "index", open: stored.closed_at === null, job: stored };
      }),
  });

const getApplicationForm = ({ store, http }: Deps) =>
  tool({
    name: "get_application_form",
    title: "Read an application form",
    description:
      "The questions a job's application form asks, read live: label, required or not, type, options. Flags the ones that can rule a candidate out or need a decision (residency, work authorization, language, compensation, notice period, declarations, background checks, recorded interviews). Greenhouse, Lever, Ashby and Recruitee publish their forms; SmartRecruiters, Workable, Personio, Teamtailor, Keka, Zoho Recruit, SuccessFactors, Oracle and Eightfold do not.",
    inputSchema: {
      id: z.string().max(300).optional().describe("A job id from search_jobs."),
      url: z.string().max(500).optional().describe("Or a careers link from a supported ATS."),
    },
    annotations: READ,
    run: async (a) => {
      const ref = refOf(a);
      const adapter = ADAPTERS[ref.ats];
      const apply_url = (await store.job(idOf(ref)))?.apply_url ?? null;
      if (!adapter.form) return { supported: false, ats: ref.ats, apply_url, note: `${ref.ats} does not publish its application questions; open apply_url to see them.` };
      const questions = await adapter.form(ref.slug, ref.jobId, http);
      if (!questions) throw new Error("job not found on the employer's board (closed or never existed)");
      return { supported: true, ats: ref.ats, apply_url, required: questions.filter((q) => q.required).length, questions, flags: formFlags(questions) };
    },
  });

const newJobsSince = (store: Store) =>
  tool({
    name: "new_jobs_since",
    title: "New and closed jobs since a date",
    description: `Jobs this index first saw since a date, and jobs that closed since then: for alerts, digests and dashboards. Narrow it like a search (every query word must appear). The index keeps ${KEEP_DAYS} days.`,
    inputSchema: {
      since: z.string().max(40).describe("A date or time, e.g. 2026-11-20 or 2026-11-20T09:00:00Z."),
      query: z.string().max(200).optional(),
      city: CITY.describe(`${CITY_HELP} Leave it out for all of India.`),
      company: z.string().max(100).optional(),
      remote: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).default(50),
    },
    annotations: READ,
    run: async ({ since, ...f }) => {
      await notEmpty(store);
      const t = new Date(since);
      if (Number.isNaN(t.getTime())) throw new CallerError(`not a date: ${since}`);
      return { since: t.toISOString(), ...(await store.since(t.toISOString(), f)) };
    },
  });

const FIND_COMPANY = "Which ATS an employer uses, under what board name, and how many of its jobs are in India.";
const COMPANY_NAME = z.string().min(2).max(100).describe("The employer's name, e.g. Razorpay.");
const boardsInIndex = async (store: Store, name: string) => (await store.boardsNamed(name)).map((c) => ({ ...c, careers_url: ADAPTERS[c.ats].boardUrl(c.slug) }));

/** find_company for the maintainer: with live, a name not in the index is tried on every ATS. */
const findCompany = ({ store, http }: Deps) =>
  tool({
    name: "find_company",
    title: "Find a company's careers board",
    description: `${FIND_COMPANY} Looks in the index first; with live (the default) it then tries the name on every supported ATS, which takes a few seconds.`,
    inputSchema: { name: COMPANY_NAME, live: z.boolean().default(true) },
    annotations: READ,
    run: async ({ name, live }) => {
      const indexed = await boardsInIndex(store, name);
      if (indexed.length || !live) return { in_index: indexed.length > 0, boards: indexed };
      const found = await probe(name, http);
      return {
        in_index: false,
        boards: found,
        note: found.length
          ? "Found live; not in the index yet, so search_jobs does not return these jobs until the board is added to data/companies.json."
          : "No board under this name on any supported ATS. The employer may use another system (Workday, Keka, Zoho Recruit, its own site), or a different board name.",
      };
    },
  });

/** find_company from the index alone. */
const findCompanyInIndex = (store: Store) =>
  tool({
    name: "find_company",
    title: "Find a company's careers board",
    description: `${FIND_COMPANY} Looks only in the index: the employers this server reads.`,
    inputSchema: { name: COMPANY_NAME },
    annotations: READ,
    run: async ({ name }) => {
      const indexed = await boardsInIndex(store, name);
      return indexed.length
        ? { in_index: true, boards: indexed }
        : { in_index: false, boards: [], note: "Not among the employers this server reads. It may use a system not read here (Workday, Keka, Zoho Recruit, its own site), or a different name." };
    },
  });

const listCompanies = (store: Store) =>
  tool({
    name: "list_companies",
    title: "List companies",
    description: "Employers in the index with their open India jobs, most first. Filter by name, city or ATS.",
    inputSchema: {
      query: z.string().max(100).optional().describe("Part of the name."),
      city: CITY.describe(`Only count jobs in these places. ${CITY_HELP}`),
      ats: z.enum(ATS_IDS).optional(),
      min_open_jobs: z.number().int().min(0).default(1),
      limit: z.number().int().min(1).max(200).default(50),
      offset: z.number().int().min(0).default(0),
    },
    annotations: READ,
    run: (a) => store.companies(a),
  });

const indexStatus = (store: Store) =>
  tool({
    name: "index_status",
    title: "Index status",
    description: "How much the index covers and how fresh it is: companies, open jobs, jobs per ATS and city, last refresh.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async () => {
      const status = await store.status();
      // Employers' own career sites count as a source once the index holds a job from one.
      const sources = status.by_ats.some((a) => a.ats === "site") ? ATS_IDS : BOARD_ATS_IDS;
      return { ...status, top_cities: await store.cityCounts(10), sources };
    },
  });

// The lists hold tools of different input shapes; each tool's own run is typed by its schema above.
type AnyTool = ToolDef<any>;

/** Every tool, for the maintainer's own server: live lookups included. */
export const maintainerTools = (deps: Deps): AnyTool[] => [
  searchJobs(deps.store),
  getJob(deps),
  getApplicationForm(deps),
  newJobsSince(deps.store),
  findCompany(deps),
  listCompanies(deps.store),
  indexStatus(deps.store),
];

/** The tools that answer from the index alone: none takes an Http, so none can read an employer's site, and none writes. */
export const indexTools = (store: Store): AnyTool[] => [
  searchJobs(store),
  getJobFromIndex(store),
  newJobsSince(store),
  findCompanyInIndex(store),
  listCompanies(store),
  indexStatus(store),
];

/** Registers a tool; answer turns its checked input into the reply (the public server caches and counts). */
export function register(server: McpServer, t: AnyTool, answer: (a: Record<string, unknown>) => Promise<CallToolResult>) {
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }, (a: Record<string, unknown>) => answer(a));
}

export function buildServer(deps: Deps): McpServer {
  const server = new McpServer({ name: "openroles-india", version: VERSION }, { instructions: INSTRUCTIONS });
  for (const t of maintainerTools(deps)) register(server, t, (a) => guard(() => t.run(a)));
  return server;
}
