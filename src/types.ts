import type { Http } from "./http.ts";

/** The applicant tracking systems read as boards. Each publishes its job boards through a public API or feed. */
export const BOARD_ATS_IDS = [
  "greenhouse",
  "lever",
  "lever-eu",
  "ashby",
  "smartrecruiters",
  "workable",
  "recruitee",
  "personio",
  "teamtailor",
  "keka",
  "zoho",
  "successfactors",
  "oracle",
  "eightfold",
] as const;
/**
 * Every source a job can come from: the ATSs, and "site", employers' own career sites that publish
 * schema.org JobPosting data (src/sites/), read through their sitemaps by `npm run sites` rather
 * than listed as boards. A site's "board" is its host.
 */
export const ATS_IDS = [...BOARD_ATS_IDS, "site"] as const;
export type AtsId = (typeof ATS_IDS)[number];

/** One employer's board on one ATS, or one employer's career site (ats "site", slug its host). */
export interface Board {
  ats: AtsId;
  slug: string;
  /** The employer's name as its board states it, else as the seed list did. */
  name: string;
}

export type Workplace = "onsite" | "hybrid" | "remote";

/** One job, normalised across ATSs. Only jobs located in India are kept. */
export interface Job {
  /** `<ats>:<board slug>:<job id>`, stable across refreshes. */
  id: string;
  ats: AtsId;
  slug: string;
  /** Empty when the ATS does not name the employer (Lever, Ashby); the refresh fills in the board's name. */
  company: string;
  title: string;
  /** As the employer wrote it. */
  location: string;
  /** Canonical Indian cities named in the location, e.g. ["Bengaluru", "Pune"]. */
  cities: string[];
  remote: boolean;
  workplace: Workplace | null;
  employment_type: string | null;
  department: string | null;
  /** The ATS's own level field, e.g. "Associate", "Mid-Senior level". */
  seniority: string | null;
  /** Years asked for, read from the description. A heuristic: null when it states none. */
  experience_min: number | null;
  experience_max: number | null;
  salary: string | null;
  /** When the employer first published it (never when it was last edited), ISO. */
  published_at: string | null;
  url: string;
  apply_url: string;
  /** Plain text. Empty until fetched where the ATS's list omits it (SmartRecruiters). */
  description: string;
}

export interface FormQuestion {
  label: string;
  required: boolean;
  /** text, long_text, email, phone, url, file, single_select, multi_select, boolean, date, number, location */
  type: string;
  options?: string[];
  help?: string;
}

export interface Listing {
  /** The employer's name if the board states it. */
  company: string | null;
  /** The board's jobs located in India. */
  jobs: Job[];
  /** The board's jobs in every location. */
  total: number;
}

export interface Adapter {
  ats: AtsId;
  /** The public careers page for a board. */
  boardUrl(slug: string): string;
  /** Null when the board does not exist. Throws on any other failure, so a refresh never mistakes an outage for an empty board. */
  list(slug: string, http: Http): Promise<Listing | null>;
  /** One job, read live. Null when it is closed, gone, or no longer located in India. */
  get(slug: string, jobId: string, http: Http): Promise<Job | null>;
  /** The application form's questions; absent where the ATS does not publish them. Null when the job is gone. */
  form?(slug: string, jobId: string, http: Http): Promise<FormQuestion[] | null>;
  /** Fills what the list omits (SmartRecruiters, Oracle and Eightfold descriptions). */
  complete?(job: Job, http: Http): Promise<Job>;
  /**
   * Read a board at most this often (hours): for systems whose boards are heavy to read (a
   * SuccessFactors feed can be 50 MB). A board read sooner is left as it is, like one not read.
   */
  readEveryHours?: number;
}
