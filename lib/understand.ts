/**
 * The home page's one search box, read the way a person would read it: "backend in Pune, 3 years"
 * is the role backend, the city Pune and jobs asking up to 3 years; whatever is left ("payments")
 * stays as words to search for. Fixed word lists and rules, no model: it runs in the browser on
 * every keystroke and gives the same answer every time.
 *
 * It knows the roles, cities and skills the page's search form offers (FilterOptions), old and
 * other names for cities, and common ways of naming a role. It imports nothing that reaches the
 * server: src/india.ts (the city names, for when no options are given) has no imports of its own.
 *
 * Besides reading a sentence (understand), it writes one for a search (compose), edits a sentence
 * when a filter changes elsewhere on the page (rewrite), so the box always says what is searched,
 * and names each part of a search for the chips under the box (chipsFor).
 */
import { CITY_NAMES } from "../src/india.ts";
import { levelLabel, typeLabel, unslug } from "./format.ts";
import type { FilterOptions, SearchState } from "./search-state.ts";

/** The search's fields, without the view. */
export type Fields = Omit<SearchState, "view">;
export type Field = keyof Fields;
export const NO_FIELDS: Fields = { q: "", role: "", city: "", years: "", skills: [], remote: false, type: "", level: "" };

/** [start, end) in the sentence. */
export type Span = [start: number, end: number];

export interface Part {
  field: Field;
  /** A role tag, a city slug, years as digits, a skill name, "1" for remote, a type or level, or a word. */
  value: string;
  /** Where it was said; removing the part removes these (a city's "in" with it). */
  spans: Span[];
  /** The words themselves, replaced when the value changes ("Pune" in "in Pune"). */
  core: Span;
}

export interface Understood {
  fields: Fields;
  parts: Part[];
}

// ---------- what it knows ----------

/**
 * Ways of naming each role tag (src/extract.ts ROLES, and the umbrella "software"). The first is how
 * compose() writes the role. Role labels from the options ("QA & testing") are understood as well.
 */
export const ROLE_WORDS: Record<string, string[]> = {
  software: ["software", "software developer", "software engineer", "software engineering", "software development", "sde", "swe", "it jobs"],
  "full-stack": ["full stack", "fullstack", "mern", "mern stack", "mean stack", "full stack development"],
  mobile: ["mobile", "mobile app", "mobile apps", "app developer", "app development", "mobile development"],
  frontend: ["frontend", "front end", "ui developer", "ui engineer", "web developer", "web development", "javascript developer", "frontend development"],
  backend: ["backend", "back end", "server side", "api developer", "backend development"],
  "data-engineering": [
    "data engineering",
    "data engineer",
    "big data",
    "data architect",
    "analytics engineer",
    "data platform",
    "data warehouse",
    "data warehousing",
    "etl developer",
  ],
  "ml-ai": [
    "machine learning",
    "ml",
    "ai",
    "ai ml",
    "ml ai",
    "aiml",
    "artificial intelligence",
    "data science",
    "data scientist",
    "applied scientist",
    "ml engineering",
  ],
  "data-analytics": [
    "data analytics",
    "data analyst",
    "data analysis",
    "business analyst",
    "business analytics",
    "business intelligence",
    "bi analyst",
    "bi developer",
    "analytics",
    "product analyst",
    "reporting analyst",
    "mis",
  ],
  "qa-testing": [
    "QA",
    "testing",
    "tester",
    "test engineer",
    "quality assurance",
    "sdet",
    "automation testing",
    "test automation",
    "manual testing",
    "software testing",
    "qa automation",
  ],
  security: [
    "security",
    "cyber security",
    "cybersecurity",
    "infosec",
    "information security",
    "appsec",
    "application security",
    "penetration testing",
    "pentest",
    "pentester",
    "soc analyst",
    "network security",
    "cloud security",
  ],
  "devops-cloud": [
    "DevOps",
    "dev ops",
    "sre",
    "site reliability",
    "cloud",
    "cloud engineer",
    "cloud engineering",
    "platform engineer",
    "platform engineering",
    "infrastructure",
    "infra",
    "sysadmin",
    "system admin",
    "system administrator",
    "systems administrator",
    "network engineer",
    "dba",
    "database administrator",
    "it operations",
    "it infrastructure",
  ],
  "embedded-hardware": ["embedded", "embedded systems", "firmware", "vlsi", "hardware", "fpga", "asic", "electronics", "design verification"],
  "enterprise-apps": ["enterprise apps", "enterprise applications", "erp", "crm", "oracle apps", "oracle fusion", "dynamics 365", "mulesoft", "pega"],
  "solutions-engineering": [
    "solutions engineering",
    "solutions engineer",
    "solution engineer",
    "solutions architect",
    "solution architect",
    "pre sales",
    "presales",
    "sales engineer",
    "support engineer",
    "technical support",
    "implementation consultant",
    "implementation engineer",
    "customer engineer",
    "forward deployed",
  ],
  "product-project": [
    "product management",
    "product manager",
    "product owner",
    "product lead",
    "pm",
    "project manager",
    "project management",
    "program manager",
    "programme manager",
    "technical program manager",
    "tpm",
    "scrum master",
    "delivery manager",
  ],
  design: [
    "design",
    "designer",
    "ux",
    "ui",
    "ui ux",
    "ux ui",
    "ux designer",
    "ui designer",
    "product designer",
    "product design",
    "graphic designer",
    "graphic design",
    "visual designer",
    "interaction designer",
    "motion designer",
    "ux research",
    "ux researcher",
    "illustrator",
    "animator",
    "video editor",
    "art director",
    "creative director",
  ],
  "sales-bd": [
    "sales",
    "business development",
    "bd",
    "bde",
    "bdm",
    "account executive",
    "account manager",
    "key account manager",
    "inside sales",
    "partnerships",
    "lead generation",
  ],
  "marketing-content": [
    "marketing",
    "digital marketing",
    "performance marketing",
    "growth marketing",
    "content",
    "content writer",
    "content writing",
    "copywriter",
    "copywriting",
    "seo",
    "social media",
    "brand manager",
    "public relations",
    "pr",
    "communications",
  ],
  "hr-recruiting": ["HR", "human resources", "recruiter", "recruiting", "recruitment", "talent acquisition", "hrbp", "people operations", "payroll"],
  "finance-accounting": [
    "finance",
    "accounting",
    "accountant",
    "accounts",
    "accounts executive",
    "chartered accountant",
    "audit",
    "auditor",
    "tax",
    "taxation",
    "fp&a",
    "fpa",
    "financial analyst",
    "treasury",
    "investment banking",
    "credit analyst",
    "underwriter",
    "bookkeeping",
    "accounts payable",
    "accounts receivable",
  ],
  "operations-supply-chain": ["operations", "supply chain", "logistics", "procurement", "purchase", "purchasing", "warehouse", "inventory", "category manager"],
  "customer-support": [
    "customer support",
    "customer service",
    "customer success",
    "customer care",
    "customer experience",
    "support",
    "it support",
    "call center",
    "call centre",
    "bpo",
    "help desk",
    "helpdesk",
    "service desk",
    "voice process",
  ],
  "legal-compliance": ["legal", "lawyer", "advocate", "counsel", "compliance", "paralegal", "company secretary", "kyc", "aml", "fraud", "risk"],
  "hospitality-retail": ["hospitality", "retail", "hotel", "chef", "cook", "restaurant", "barista", "housekeeping", "front office", "store manager", "cashier"],
  "healthcare-life-sciences": [
    "healthcare",
    "health care",
    "nurse",
    "nursing",
    "doctor",
    "pharma",
    "pharmaceutical",
    "pharmacist",
    "pharmacy",
    "clinical",
    "medical",
    "life sciences",
    "biotech",
  ],
  "education-training": ["education", "teaching", "teacher", "tutor", "trainer", "faculty", "professor", "lecturer"],
  "consulting-strategy": ["consulting", "strategy", "management consulting", "management consultant", "strategy consultant", "business consultant"],
  "admin-office": ["admin", "administrative", "administration", "office assistant", "executive assistant", "receptionist", "front desk", "data entry", "back office"],
  "software-general": ["general software engineering"],
  "engineering-non-software": [
    "non-software engineering",
    "civil",
    "civil engineer",
    "civil engineering",
    "mechanical",
    "mechanical engineer",
    "mechanical engineering",
    "electrical",
    "electrical engineer",
    "electrical engineering",
    "chemical engineer",
    "chemical engineering",
  ],
};

/** Roles a "software" in the same sentence only repeats ("backend software engineer" is backend). */
const SOFTWARE_ROLES = new Set([
  "full-stack",
  "mobile",
  "frontend",
  "backend",
  "data-engineering",
  "ml-ai",
  "data-analytics",
  "qa-testing",
  "security",
  "devops-cloud",
  "embedded-hardware",
  "enterprise-apps",
  "solutions-engineering",
  "software-general",
]);

/** Old and other names, to the canonical name in src/india.ts (test/understand.test.ts checks them against it, but for a few short forms only typed here). */
export const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  banglore: "Bengaluru",
  bengalore: "Bengaluru",
  blr: "Bengaluru",
  bombay: "Mumbai",
  gurgaon: "Gurugram",
  "new delhi": "Delhi",
  "delhi ncr": "Delhi",
  "greater noida": "Noida",
  secunderabad: "Hyderabad",
  hyd: "Hyderabad",
  madras: "Chennai",
  calcutta: "Kolkata",
  baroda: "Vadodara",
  cochin: "Kochi",
  trivandrum: "Thiruvananthapuram",
  calicut: "Kozhikode",
  trichy: "Tiruchirappalli",
  mysore: "Mysuru",
  mangalore: "Mangaluru",
  hubli: "Hubballi",
  belgaum: "Belagavi",
  vizag: "Visakhapatnam",
  panaji: "Goa",
  panjim: "Goa",
  "chhatrapati sambhajinagar": "Aurangabad",
};

/** Other names for skills, to the names in src/extract.ts SKILLS (the test checks each one is there). */
export const SKILL_ALIASES: Record<string, string> = {
  golang: "go",
  node: "node.js",
  nodejs: "node.js",
  "node js": "node.js",
  k8s: "kubernetes",
  springboot: "spring boot",
  genai: "generative ai",
  "gen ai": "generative ai",
  dotnet: ".net",
  "asp.net": ".net",
  "react.js": "react",
  reactjs: "react",
  "react js": "react",
  "vue.js": "vue",
  vuejs: "vue",
  angularjs: "angular",
  "angular.js": "angular",
  nextjs: "next.js",
  "next js": "next.js",
  "nest.js": "nestjs",
  "express.js": "express",
  expressjs: "express",
  js: "javascript",
  cpp: "c++",
  csharp: "c#",
  "c sharp": "c#",
  postgres: "postgresql",
  mongo: "mongodb",
  "elastic search": "elasticsearch",
  "google cloud": "gcp",
  "amazon web services": "aws",
  powerbi: "power bi",
  "ms excel": "excel",
  "advanced excel": "excel",
  restful: "rest api",
  "restful api": "rest api",
  "rest apis": "rest api",
  microservice: "microservices",
  "micro services": "microservices",
  html5: "html",
  css3: "css",
  sklearn: "scikit-learn",
  systemverilog: "verilog",
  "system verilog": "verilog",
  "dynamo db": "dynamodb",
  "big query": "bigquery",
  "rabbit mq": "rabbitmq",
  "large language models": "llm",
  "natural language processing": "nlp",
  bash: "shell",
  "shell scripting": "shell",
  powershell: "shell",
  cicd: "ci/cd",
  plsql: "pl/sql",
  mssql: "sql server",
  pyspark: "spark",
  tailwindcss: "tailwind",
};
/** Skill names too common as plain words to take on their own: "go", "shell", "express". Their other names still count, and compose() writes those. */
export const LONE_SKIP: Record<string, string> = { go: "golang", shell: "shell scripting", express: "express.js" };

const REMOTE_WORDS = ["remote", "remotely", "fully remote", "remote only", "remote first", "wfh", "work from home"];
const TYPE_WORDS: Record<string, string[]> = {
  internship: ["internship", "intern", "summer internship"],
  "part-time": ["part-time", "parttime"],
  contract: ["contract", "contractual", "freelance", "freelancer"],
  "full-time": ["full-time", "fulltime", "permanent"],
};
/** "entry level" means no experience (years 0) rather than the level; "junior" is the level. */
const LEVEL_WORDS: Record<string, string[]> = {
  senior: ["senior", "sr", "snr"],
  entry: ["junior", "jr"],
  mid: ["mid level", "mid", "midlevel", "intermediate"],
  lead: ["lead", "tech lead", "team lead", "principal"],
  manager: ["manager level", "managerial", "people manager", "engineering manager", "director", "head of", "vp", "vice president"],
  intern: ["intern level"],
};
const FRESHER_WORDS = ["fresher", "freshers", "entry level", "no experience", "zero experience", "new grad", "fresh graduate", "recent graduate"];
/** Phrases that look like a role but are only words to search for ("system design" is not the design role). */
const JUST_WORDS = ["system design", "design patterns", "data structures"];

/** Words that only carry the sentence ("jobs", "in", "looking for"): dropped from the words searched. */
const FILLERS = [
  "jobs",
  "job",
  "roles",
  "role",
  "openings",
  "opening",
  "vacancies",
  "vacancy",
  "positions",
  "position",
  "opportunities",
  "opportunity",
  "hiring",
  "careers",
  "career",
  "i",
  "im",
  "i'm",
  "am",
  "looking",
  "look",
  "for",
  "a",
  "an",
  "the",
  "with",
  "having",
  "in",
  "at",
  "near",
  "around",
  "from",
  "based",
  "of",
  "and",
  "or",
  "to",
  "me",
  "my",
  "want",
  "need",
  "find",
  "show",
  "search",
  "any",
  "some",
  "please",
  "that",
  "is",
  "are",
  "on",
  "experience",
  "exp",
  "experienced",
  "years",
  "year",
  "yrs",
  "level",
  "only",
  "new",
  "latest",
  "newest",
  "recent",
  "india",
  "indian",
  "anywhere",
  "across",
];
/** A city's own small words: removed with it ("in Pune"). */
const CITY_BEFORE = new Set(["in", "at", "near", "around", "from"]);
const CITY_AFTER = new Set(["based"]);

/** What a person is ("developer", "manager"): part of the role or skill before it, else a word, and on its own a developer means software. */
const NOUNS = [
  "developer",
  "engineer",
  "dev",
  "programmer",
  "coder",
  "executive",
  "specialist",
  "associate",
  "professional",
  "expert",
  "manager",
  "consultant",
  "officer",
  "architect",
  "analyst",
];
const SOFTWARE_NOUNS = new Set(["developer", "dev", "programmer", "coder"]);

// How each kind is written back (compose, rewrite).
const ROLE_PHRASE = (tag: string, v: Vocabulary) => ROLE_WORDS[tag]?.[0] ?? v.roles.get(tag) ?? unslug(tag);
const LEVEL_PHRASE: Record<string, string> = { senior: "senior", entry: "junior", mid: "mid level", lead: "lead", manager: "manager level", intern: "intern level" };
const TYPE_PHRASE: Record<string, string> = { internship: "internship", "part-time": "part-time", contract: "contract", "full-time": "full-time" };
const skillPhrase = (s: string) => LONE_SKIP[s] ?? s;
const yearsPhrase = (y: string) => (y === "0" ? "freshers" : `up to ${y} ${y === "1" ? "year" : "years"}`);

// ---------- words ----------

interface Tok {
  start: number;
  end: number;
  raw: string;
  norm: string;
  quoted: boolean;
  /** Joined to the token before it (a space, a hyphen, a slash, a bracket), so the two can make one phrase. */
  glue: boolean;
}

const TOKEN = /"[^"]*"?|[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}+#.'’]*|\.[\p{L}][\p{L}\p{N}]*/gu;
const GLUE = /^[\s\-/&()]{0,4}$/;
const normWord = (w: string) =>
  w
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/'s$/, "")
    .replace(/[.']+$/, "");

function tokens(text: string, skip: Span[] = []): Tok[] {
  const out: Tok[] = [];
  let prevEnd = -1;
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index;
    const end = start + m[0].length;
    if (skip.some(([a, b]) => start < b && end > a)) continue;
    const quoted = m[0].startsWith('"');
    const norm = quoted ? m[0].replace(/"/g, "").trim().toLowerCase() : normWord(m[0]);
    if (!norm) continue;
    out.push({ start, end, raw: m[0], norm, quoted, glue: prevEnd >= 0 && GLUE.test(text.slice(prevEnd, start)) });
    prevEnd = end;
  }
  return out;
}
const wordsOf = (phrase: string) => tokens(phrase).map((t) => t.norm);

/** A word in the sentence matches a word in a list as it is, or as a plural ("designers"). */
const sameWord = (listed: string, said: string) => listed === said || (said.length > 3 && said.endsWith("s") && said.slice(0, -1) === listed);

// ---------- the vocabulary ----------

type Kind = Field | "filler" | "noun";
interface Entry {
  words: string[];
  kind: Kind;
  value: string;
  /** Between two phrases of the same length, the higher rank wins ("machine learning" is a role before a skill). */
  rank: number;
}

export interface Vocabulary {
  readonly index: ReadonlyMap<string, Entry[]>;
  /** Role tag → label. */
  readonly roles: ReadonlyMap<string, string>;
  /** City slug → name. */
  readonly cities: ReadonlyMap<string, string>;
  readonly skills: ReadonlySet<string>;
}

/** "Navi Mumbai" → "navi-mumbai": the same as src/site.ts slugify (the test checks), which client code cannot import. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const RANK = { q: 7, role: 6, years: 6, remote: 5, type: 5, level: 5, city: 5, skills: 4, noun: 2, filler: 1 } as const;

function build(o: Partial<FilterOptions> | undefined): Vocabulary {
  const roles = new Map<string, string>(o?.roles?.length ? o.roles.map((r) => [r.value, r.label]) : Object.keys(ROLE_WORDS).map((t) => [t, unslug(t)]));
  const cities = new Map<string, string>(o?.cities?.length ? o.cities.map((c) => [c.value, c.label]) : CITY_NAMES.map((n) => [slugify(n), n]));
  const skills = new Set<string>(o?.skills ?? []);
  const types = new Set<string>(o?.types?.length ? o.types : Object.keys(TYPE_WORDS));
  const levels = new Set<string>(o?.levels?.length ? o.levels : Object.keys(LEVEL_WORDS));

  const index = new Map<string, Entry[]>();
  const add = (phrase: string, kind: Kind, value: string) => {
    const words = wordsOf(phrase);
    if (!words.length) return;
    const list = index.get(words[0]!) ?? [];
    if (!list.some((e) => e.kind === kind && e.value === value && e.words.join(" ") === words.join(" "))) list.push({ words, kind, value, rank: RANK[kind] });
    index.set(words[0]!, list);
  };
  for (const w of FILLERS) add(w, "filler", w);
  for (const w of NOUNS) add(w, "noun", w);
  for (const [tag, label] of roles) {
    for (const p of ROLE_WORDS[tag] ?? []) add(p, "role", tag);
    add(label, "role", tag);
  }
  const slugOf = new Map([...cities].map(([slug, name]) => [name.toLowerCase(), slug]));
  for (const [slug, name] of cities) add(name, "city", slug);
  for (const [alias, name] of Object.entries(CITY_ALIASES)) {
    const slug = slugOf.get(name.toLowerCase());
    if (slug) add(alias, "city", slug);
  }
  for (const s of skills) if (!(s in LONE_SKIP)) add(s, "skills", s);
  for (const [alias, s] of Object.entries(SKILL_ALIASES)) if (skills.has(s)) add(alias, "skills", s);
  for (const w of REMOTE_WORDS) add(w, "remote", "1");
  for (const [t, ws] of Object.entries(TYPE_WORDS)) if (types.has(t)) for (const w of ws) add(w, "type", t);
  for (const [l, ws] of Object.entries(LEVEL_WORDS)) if (levels.has(l)) for (const w of ws) add(w, "level", l);
  for (const w of FRESHER_WORDS) add(w, "years", "0");
  for (const w of JUST_WORDS) add(w, "q", w);
  for (const list of index.values()) list.sort((a, b) => b.words.length - a.words.length || b.rank - a.rank);
  return { index, roles, cities, skills };
}

const built = new WeakMap<object, Vocabulary>();
let plain: Vocabulary | undefined;

/** What the parser knows, for the page's options (cached per options object). Without options: every role and city, no skills. */
export function vocabulary(options?: Partial<FilterOptions> | null): Vocabulary {
  if (!options) return (plain ??= build(undefined));
  let v = built.get(options);
  if (!v) {
    v = build(options);
    built.set(options, v);
  }
  return v;
}

function longest(v: Vocabulary, toks: Tok[], i: number): Entry | null {
  const t = toks[i]!;
  const keys = t.norm.length > 3 && t.norm.endsWith("s") ? [t.norm, t.norm.slice(0, -1)] : [t.norm];
  let pick: Entry | null = null;
  for (const k of keys) {
    for (const e of v.index.get(k) ?? []) {
      if (pick && (e.words.length < pick.words.length || (e.words.length === pick.words.length && e.rank <= pick.rank))) continue;
      const fits = e.words.every((w, n) => {
        const u = toks[i + n];
        return !!u && !u.quoted && (n === 0 || u.glue) && sameWord(w, u.norm);
      });
      if (fits) pick = e;
    }
  }
  return pick;
}

// ---------- years of experience ----------

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
const NUM = String.raw`(\d{1,2}(?:\.\d+)?|${NUMBER_WORDS.join("|")})`;
const UNIT = String.raw`(?:years?|yrs?|yoe|y)`;
const EXP = String.raw`(?:\s*(?:of\s+)?(?:work\s+|relevant\s+|total\s+|industry\s+)?(?:experience|exp|experienced)\b)?`;
const YEAR_RULES: { re: RegExp; value: (m: RegExpMatchArray) => number }[] = [
  // "3-5 years", "2 to 4 yrs": jobs asking up to the larger.
  { re: new RegExp(String.raw`\b${NUM}\s*\+?\s*(?:-|–|—|to)\s*${NUM}\s*\+?\s*${UNIT}\b${EXP}`, "gi"), value: (m) => Math.max(num(m[1]!), num(m[2]!)) },
  // "up to 3 years", "under 2 years" (one less), "max 4 yrs".
  {
    re: new RegExp(String.raw`\b(up\s*to|upto|max(?:imum)?|at\s+most|within|not\s+more\s+than|under|less\s+than|below)\s*${NUM}\s*\+?\s*(?:${UNIT}\b${EXP}|(?:experience|exp)\b)`, "gi"),
    value: (m) => num(m[2]!) - (/^(under|less|below)/i.test(m[1]!) ? 1 : 0),
  },
  // "3 years", "3+ yrs", "5 years of experience", "2 yoe", "4 exp".
  { re: new RegExp(String.raw`\b${NUM}\s*(?:\+|plus)?\s*(?:${UNIT}\b${EXP}|(?:of\s+)?(?:experience|exp)\b)`, "gi"), value: (m) => num(m[1]!) },
];
const YEARS_BEFORE = /(?:\b(?:with|having|have|has|of|minimum|min|atleast|at\s+least|total|exp|experience)\s*[:\-]?\s*)+$/i;
function num(s: string): number {
  const w = NUMBER_WORDS.indexOf(s.toLowerCase());
  return w >= 0 ? w : Math.floor(Number(s));
}
const MAX_YEARS = 30;

function yearsIn(text: string, quoted: Span[]): { value: number; span: Span }[] {
  const found: { value: number; span: Span }[] = [];
  const taken = (a: number, b: number) => [...found.map((f) => f.span), ...quoted].some(([x, y]) => a < y && b > x);
  for (const rule of YEAR_RULES) {
    for (const m of text.matchAll(rule.re)) {
      const end = m.index + m[0].length;
      if (taken(m.index, end)) continue;
      const value = rule.value(m);
      if (!Number.isFinite(value) || value < 0 || value > MAX_YEARS) continue;
      const before = text.slice(0, m.index).match(YEARS_BEFORE);
      const start = before ? m.index - before[0].length : m.index;
      found.push({ value: Math.max(0, value), span: [taken(start, m.index) ? m.index : start, end] });
    }
  }
  return found.sort((a, b) => a.span[0] - b.span[0]);
}

// ---------- reading a sentence ----------

const MAX_TEXT = 300;
const MAX_SKILLS = 8;
const MAX_Q = 200;

/** Reads a sentence into the search's fields, and where in the sentence each part was said. */
export function understand(input: string, vocab: Vocabulary = vocabulary()): Understood {
  const text = input.slice(0, MAX_TEXT);
  const quoted = tokens(text)
    .filter((t) => t.quoted)
    .map((t): Span => [t.start, t.end]);
  const years = yearsIn(text, quoted);
  const toks = tokens(
    text,
    years.map((y) => y.span),
  );

  // Longest phrase first, left to right.
  type Hit = { entry: Entry | null; from: number; to: number };
  const hits: Hit[] = [];
  for (let i = 0; i < toks.length; ) {
    const e = toks[i]!.quoted ? null : longest(vocab, toks, i);
    const to = i + (e?.words.length ?? 1);
    hits.push({ entry: e, from: i, to });
    i = to;
  }
  const spanOf = (h: Hit): Span => [toks[h.from]!.start, toks[h.to - 1]!.end];

  const parts: Part[] = [];
  const words: Hit[] = [];
  const partOf = new Map<Hit, Part>();
  const put = (field: Field, value: string, h: Hit) => {
    const p: Part = { field, value, spans: [spanOf(h)], core: spanOf(h) };
    parts.push(p);
    partOf.set(h, p);
    return p;
  };
  const join = (p: Part, h: Hit) => {
    p.spans.push(spanOf(h));
    partOf.set(h, p);
  };
  const of = (kind: Kind) => hits.filter((h) => h.entry?.kind === kind);

  // Role: the first specific one ("backend" over "software"); backend and frontend together are full stack.
  const roleHits = of("role");
  const values = new Set(roleHits.map((h) => h.entry!.value));
  const both = values.has("backend") && values.has("frontend") && vocab.roles.has("full-stack");
  const role = both ? "full-stack" : (roleHits.find((h) => h.entry!.value !== "software") ?? roleHits[0])?.entry!.value;
  let rolePart: Part | null = null;
  let roleCore = false;
  for (const h of roleHits) {
    const v = h.entry!.value;
    const same = v === role || (both && (v === "backend" || v === "frontend"));
    const repeats = v === "software" && role !== undefined && SOFTWARE_ROLES.has(role);
    if (!same && !repeats) {
      words.push(h);
      continue;
    }
    if (rolePart) join(rolePart, h);
    else rolePart = put("role", role!, h);
    // The words replaced when the role changes are the role's own, not a "software" beside it.
    if (same && !roleCore) {
      rolePart.core = spanOf(h);
      roleCore = true;
    }
  }

  // City, level, employment type: the first; any other is searched as words.
  for (const kind of ["city", "level", "type"] as const) {
    let first: Part | null = null;
    for (const h of of(kind)) {
      if (!first) first = put(kind, h.entry!.value, h);
      else if (h.entry!.value === first.value) join(first, h);
      else words.push(h);
    }
  }
  // A city's "in" and "based" go with it.
  for (const h of of("city")) {
    const p = partOf.get(h);
    if (!p) continue;
    const prev = hits[hits.indexOf(h) - 1];
    const next = hits[hits.indexOf(h) + 1];
    if (prev?.entry?.kind === "filler" && CITY_BEFORE.has(prev.entry.value) && toks[h.from]!.glue) join(p, prev);
    if (next?.entry?.kind === "filler" && CITY_AFTER.has(next.entry.value) && toks[next.from]!.glue) join(p, next);
  }

  // Remote: one part, however often it is said.
  let remotePart: Part | null = null;
  for (const h of of("remote")) {
    if (remotePart) join(remotePart, h);
    else remotePart = put("remote", "1", h);
  }

  // Skills: each its own part, in order, up to the search's limit.
  const skillParts = new Map<string, Part>();
  for (const h of of("skills")) {
    const v = h.entry!.value;
    const known = skillParts.get(v);
    if (known) join(known, h);
    else if (skillParts.size < MAX_SKILLS) skillParts.set(v, put("skills", v, h));
    else words.push(h);
  }

  // Years: the first said; a second is taken as said too, so it does not stay behind as words.
  const fresher = of("years").map((h) => ({ value: 0, span: spanOf(h), hit: h }));
  const allYears = [...years.map((y) => ({ ...y, hit: null as Hit | null })), ...fresher].sort((a, b) => a.span[0] - b.span[0]);
  if (allYears.length) {
    const p: Part = { field: "years", value: String(allYears[0]!.value), spans: allYears.map((y) => y.span), core: allYears[0]!.span };
    parts.push(p);
    for (const y of allYears) if (y.hit) partOf.set(y.hit, p);
  }

  // "developer", "manager": with the role or skill just before; else a developer is software, and the rest are words.
  for (const h of of("noun")) {
    const prev = hits[hits.indexOf(h) - 1];
    const owner = prev ? partOf.get(prev) : undefined;
    if (owner && (owner.field === "role" || owner.field === "skills") && toks[h.from]!.glue) join(owner, h);
    else if (rolePart || skillParts.size) continue;
    else if (SOFTWARE_NOUNS.has(h.entry!.value) && vocab.roles.has("software")) rolePart = put("role", "software", h);
    else words.push(h);
  }

  for (const h of hits) if (!h.entry || h.entry.kind === "q") words.push(h);
  words.sort((a, b) => a.from - b.from);
  const q: string[] = [];
  let length = 0;
  for (const h of words) {
    const said = text.slice(...spanOf(h));
    if (length + said.length + 1 > MAX_Q) break;
    length += said.length + 1;
    q.push(said);
    parts.push({ field: "q", value: said, spans: [spanOf(h)], core: spanOf(h) });
  }

  const one = (f: Field) => parts.find((p) => p.field === f)?.value ?? "";
  return {
    fields: {
      q: q.join(" "),
      role: one("role"),
      city: one("city"),
      years: one("years"),
      skills: [...skillParts.keys()],
      remote: !!remotePart,
      type: one("type"),
      level: one("level"),
    },
    parts: parts.sort((a, b) => a.core[0] - b.core[0]),
  };
}

// ---------- writing a sentence ----------

const ENDS = /^(?:and|or|with|in|at|for|of|near|from|having|&)$/i;

/** Spaces, commas and joining words left at the ends or doubled after a part is taken out. */
export function tidy(s: string): string {
  let t = s
    .replace(/\s+/g, " ")
    .replace(/\s+([,;])/g, "$1")
    .replace(/([,;])(?:\s*[,;])+/g, "$1")
    .trim();
  for (;;) {
    const before = t;
    t = t.replace(/^[\s,;:/-]+|[\s,;:/-]+$/g, "");
    const w = t.split(" ");
    if (w.length && ENDS.test(w[0]!)) w.shift();
    if (w.length && ENDS.test(w.at(-1)!)) w.pop();
    t = w.join(" ");
    if (t === before) return t;
  }
}

function phraseFor(field: Field, value: string, v: Vocabulary): string {
  switch (field) {
    case "role":
      return ROLE_PHRASE(value, v);
    case "level":
      return LEVEL_PHRASE[value] ?? levelLabel(value);
    case "city":
      return v.cities.get(value) ?? unslug(value);
    case "years":
      return yearsPhrase(value);
    case "type":
      return TYPE_PHRASE[value] ?? typeLabel(value);
    case "remote":
      return "remote";
    default:
      return value;
  }
}

/** A sentence for a search, which understand() reads back as the same search: "remote backend payments in Pune, up to 3 years, kafka". */
export function compose(s: Fields, v: Vocabulary = vocabulary()): string {
  const lead = [s.remote && "remote", s.level && phraseFor("level", s.level, v), s.role && phraseFor("role", s.role, v), s.q].filter(Boolean);
  const tail: string[] = [];
  if (s.years === "0" && !lead.length) lead.push("freshers");
  else if (s.years) tail.push(yearsPhrase(s.years));
  if (s.type === "internship" && !lead.length) lead.push("internships");
  else if (s.type) tail.push(phraseFor("type", s.type, v));
  tail.push(...s.skills.map(skillPhrase));
  let out = lead.join(" ");
  if (s.city) out += `${out ? "" : " jobs"} in ${phraseFor("city", s.city, v)}`;
  return tidy([out, ...tail].join(", "));
}

const sameValue = (a: Fields[Field], b: Fields[Field]) => (Array.isArray(a) && Array.isArray(b) ? a.join("\n") === b.join("\n") : a === b);

/**
 * The sentence after the search changed from prev to next somewhere else (a filter, a chip, the
 * map): the changed parts replaced or taken out where they were said, new ones added, the rest of
 * the visitor's own words left as they were.
 */
export function rewrite(text: string, prev: Fields, next: Fields, v: Vocabulary = vocabulary()): string {
  if (!text.trim()) return compose(next, v);
  const u = understand(text, v);
  const edits: { at: Span; put: string }[] = [];
  const remove = (p: Part) => {
    for (const s of p.spans) edits.push({ at: s, put: "" });
  };
  let lead = "";
  let tail = "";
  let roleAt = 0;
  // A role goes after "remote senior" at the start, if the sentence starts so.
  for (const p of u.parts) {
    if ((p.field === "remote" || p.field === "level") && !text.slice(roleAt, p.spans[0]![0]).trim()) roleAt = Math.max(roleAt, ...p.spans.map((s) => s[1]));
    else break;
  }

  for (const f of ["remote", "level", "role", "city", "years", "type"] as const) {
    if (sameValue(prev[f], next[f])) continue;
    const said = u.parts.filter((p) => p.field === f);
    const now = next[f] ? phraseFor(f, String(next[f]), v) : "";
    if (said.length) {
      // A new value takes the old one's place; the words around it ("in", "developer") stay.
      said.forEach((p, i) => {
        if (i === 0 && now) edits.push({ at: p.core, put: f === "years" ? `, ${now},` : now });
        else remove(p);
      });
    } else if (now) {
      if (f === "remote" || f === "level") lead += `${now} `;
      else if (f === "role") edits.push({ at: [roleAt, roleAt], put: ` ${now} ` });
      else if (f === "city") tail += ` in ${now}`;
      else tail += `, ${now}`;
    }
  }

  if (!sameValue(prev.skills, next.skills)) {
    const dropped = new Set(prev.skills.filter((s) => !next.skills.includes(s)));
    const kept = new Set<string>();
    for (const p of u.parts) {
      if (p.field === "skills" && !next.skills.includes(p.value)) remove(p);
      else if (p.field === "skills") kept.add(p.value);
      // A skill being typed in the skills box ("sq" before "sql") was words here.
      else if (p.field === "q" && dropped.has(p.value.toLowerCase())) remove(p);
    }
    const added = next.skills.filter((s) => !kept.has(s));
    if (added.length) tail += `, ${added.map(skillPhrase).join(", ")}`;
  }
  if (prev.q !== next.q && !next.q) for (const p of u.parts) if (p.field === "q") remove(p);

  let out = text;
  // From the end, so earlier positions hold; at one position the removal goes first, then the insertion.
  edits.sort((a, b) => b.at[0] - a.at[0] || b.at[1] - a.at[1]);
  for (const e of edits) out = out.slice(0, e.at[0]) + e.put + out.slice(e.at[1]);
  out = tidy(`${lead}${out}${tail}`);
  // Nothing left but joining words ("jobs in"), or a sentence that would read as another search
  // (a link's words that name a skill, "q=java"): say the search afresh.
  const back = understand(out, v);
  return back.parts.length && agrees(back.fields, next, v) ? out : compose(next, v);
}

/** A sentence read (a) as the search meant (b), as far as a sentence can say: skills in any order, a skill it does not know read as words. */
function agrees(a: Fields, b: Fields, v: Vocabulary): boolean {
  const known = (s: string[]) => s.filter((k) => v.skills.has(k)).sort().join("\n");
  const unknown = new Set(b.skills.filter((k) => !v.skills.has(k)));
  const words = a.q
    .split(" ")
    .filter((w) => w && !unknown.has(w.toLowerCase()))
    .join(" ");
  return (
    words.toLowerCase() === b.q.toLowerCase() &&
    a.role === b.role &&
    a.city === b.city &&
    a.years === b.years &&
    a.remote === b.remote &&
    a.type === b.type &&
    a.level === b.level &&
    known(a.skills) === known(b.skills)
  );
}

// ---------- naming the parts ----------

export interface Chip {
  field: Field;
  /** The value removed: a skill's name; the field's value otherwise. */
  value: string;
  /** What kind of thing it is, for a screen reader and the words and skills ("words: payments"). */
  kind: string;
  label: string;
}

/** The search as the chips under the box show it, in reading order. */
export function chipsFor(s: Fields, v: Vocabulary = vocabulary()): Chip[] {
  const out: Chip[] = [];
  if (s.remote) out.push({ field: "remote", value: "1", kind: "workplace", label: "remote only" });
  if (s.level) out.push({ field: "level", value: s.level, kind: "level", label: levelLabel(s.level) });
  if (s.role) out.push({ field: "role", value: s.role, kind: "role", label: v.roles.get(s.role) ?? unslug(s.role) });
  if (s.city) out.push({ field: "city", value: s.city, kind: "city", label: v.cities.get(s.city) ?? unslug(s.city) });
  if (s.years) out.push({ field: "years", value: s.years, kind: "experience", label: s.years === "0" ? "freshers (0 years)" : yearsPhrase(s.years) });
  if (s.type) out.push({ field: "type", value: s.type, kind: "employment", label: typeLabel(s.type) });
  for (const k of s.skills) out.push({ field: "skills", value: k, kind: "skill", label: k });
  if (s.q) out.push({ field: "q", value: s.q, kind: "words", label: s.q });
  return out;
}

/** The search without one chip's part. */
export function withoutChip(s: Fields, c: Pick<Chip, "field" | "value">): Fields {
  if (c.field === "skills") return { ...s, skills: s.skills.filter((k) => k !== c.value) };
  return { ...s, [c.field]: NO_FIELDS[c.field] };
}

// ---------- examples ----------

/** Searches to try, in order of preference; the page shows the first few the index has jobs for. */
export const EXAMPLES = [
  "Frontend in Bengaluru",
  "Remote data jobs",
  "Internships",
  "Freshers in Hyderabad",
  "Product managers in Gurugram",
  "Backend in Pune, 3 years",
  "Data analysts in Mumbai",
  "DevOps in Chennai",
  "Sales in Delhi",
  "React native",
];

/**
 * Examples whose role and city each have open jobs (the options' counts), and whose every part is
 * understood. Without counts (the index could not be read) they are not checked.
 */
export function pickExamples(options: Partial<FilterOptions>, n = 5): { text: string; fields: Fields }[] {
  const v = vocabulary(options);
  const counted = [...(options.roles ?? []), ...(options.cities ?? [])].some((o) => o.count != null);
  const has = (list: { value: string; count?: number }[] | undefined, value: string) => {
    const o = list?.find((x) => x.value === value);
    return !!o && (!counted || (o.count ?? 0) > 0);
  };
  const out: { text: string; fields: Fields }[] = [];
  for (const text of EXAMPLES) {
    const u = understand(text, v);
    if (!u.parts.some((p) => p.field !== "q")) continue;
    if (u.fields.role && !has(options.roles, u.fields.role)) continue;
    if (u.fields.city && !has(options.cities, u.fields.city)) continue;
    out.push({ text, fields: u.fields });
    if (out.length === n) break;
  }
  return out;
}
