/**
 * Rules that turn a job posting into searchable fields, with no AI model: the job's own text apart
 * from its company's boilerplate, its requirements and nice-to-have parts, experience, level, role,
 * skills, workplace, employment type, and a key for folding repeats. Each value records the rule
 * that produced it, so a field can be checked and improved on its own.
 *
 * Roles are tags, not one answer: a title can carry several ("Java/Angular Developer" is full-stack),
 * and a job no rule recognises gets none rather than a wrong one. Related roles (full-stack for a
 * backend search) are kept apart, so search can show them as partial matches.
 *
 * Every change here is scored with `npm run eval` before it is kept; bump RULES_VERSION with it.
 */
import { experienceFrom } from "./text.ts";
import type { Job, Workplace } from "./types.ts";
import { walkIn } from "./walkin.ts";

export const RULES_VERSION = 3;

// ---------- the job's own text ----------

export const paragraphs = (t: string) =>
  t
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Is a paragraph of a board's posting company boilerplate? */
export type IsBoiler = (board: string, paragraph: string) => boolean;

/** Paragraphs this long or longer can be boilerplate; shorter ones ("Requirements:") never are. */
const MIN_BOILER = 60;

/** Paragraphs a board repeats across its postings: its "About us", benefits and notices. */
export function boardBoilerplate(texts: string[]): Set<string> {
  const count = new Map<string, number>();
  for (const t of texts) for (const p of new Set(paragraphs(t))) if (p.length >= MIN_BOILER) count.set(p, (count.get(p) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n > 1).map(([p]) => p));
}

/** Paragraphs that appear on three or more boards: equal-opportunity and privacy notices. */
export function commonBoilerplate(boards: Map<string, string[]>): Set<string> {
  const boardsWith = new Map<string, number>();
  for (const texts of boards.values()) {
    const seen = new Set<string>();
    for (const t of texts) for (const p of paragraphs(t)) if (p.length >= MIN_BOILER) seen.add(p);
    for (const p of seen) boardsWith.set(p, (boardsWith.get(p) ?? 0) + 1);
  }
  return new Set([...boardsWith].filter(([, n]) => n >= 3).map(([p]) => p));
}

/** The test for one paragraph, from each board's boilerplate and the paragraphs common to many boards. */
export function boilerTest(perBoard: Map<string, Set<string>>, common: Set<string>): IsBoiler {
  return (board, p) => !!perBoard.get(board)?.has(p) || common.has(p);
}

// ---------- requirements and nice-to-have parts ----------

const HEADING_NICE =
  /^(nice[- ]to[- ]haves?|good[- ]to[- ]haves?|preferred( qualifications| skills| experience)?|bonus( points)?|desirable|desired (skills|qualifications)|plus(es)?|additional (skills|qualifications)|it would be great|great to have|even better)\b/i;
const HEADING_REQUIRED =
  /^((minimum|basic|required|key|must[- ]have|essential|technical|core|mandatory) )?(requirements?|qualifications?|skills?( required| needed| and experience| & experience)?|experience( required)?|eligibility( criteria)?|candidate profile|desired (candidate )?profile|your profile|who you are|about you|you have|you bring|what you('|’)ll (need|bring)|what we('|’)re looking for|what you need|ideal candidate|must[- ]haves?|you should have|to be successful|what you bring|skills and qualifications|education)\b/i;
const HEADING_OTHER =
  /^(key )?(responsibilities|what you('|’)ll do|your role|the role|about the (role|job|company|team)|role overview|job (description|summary|purpose)|about (us|the company)|who we are|benefits|perks|what we offer|why join|our (offer|culture)|compensation|location|how to apply|the team|day[- ]to[- ]day|your impact|overview|duties|what you will do)\b/i;

type Kind = "required" | "nice" | "other";

/** "required", "nice" or "other" for a heading line; null for any other line. */
function headingKind(line: string): Kind | null {
  if (/^[-•*·▪]|^\d+[.)]\s/.test(line) || /\.\s*$/.test(line)) return null;
  const s = line
    .replace(/^[\W_]+/, "")
    .replace(/[:：\-–]+\s*$/, "")
    .trim();
  if (!s || s.length > 70) return null;
  if (HEADING_NICE.test(s)) return "nice";
  if (HEADING_REQUIRED.test(s)) return "required";
  if (HEADING_OTHER.test(s)) return "other";
  return null;
}

export interface Sections {
  required: string;
  nice: string;
  other: string;
  headings: number;
}

/**
 * A posting split by its headings into required, nice-to-have and other parts. Boilerplate is
 * dropped from the other part only: a company that posts the same requirements for several jobs
 * repeats them, and they are still that job's requirements.
 */
export function sections(board: string, description: string, isBoiler: IsBoiler): Sections {
  const out: Record<Kind, string[]> = { required: [], nice: [], other: [] };
  let headings = 0;
  let kind: Kind = "other";
  for (const line of paragraphs(description)) {
    const h = headingKind(line);
    if (h) {
      kind = h;
      headings++;
      continue;
    }
    if (kind === "other" && isBoiler(board, line)) continue;
    out[kind].push(line);
  }
  return { required: out.required.join("\n"), nice: out.nice.join("\n"), other: out.other.join("\n"), headings };
}

/**
 * A posting as written, split into the job's own paragraphs and its company's (the ones the rules
 * drop): what get_job shows, in the posting's own order.
 */
export function splitText(board: string, description: string, isBoiler: IsBoiler): { text: string; company_text: string } {
  const own: string[] = [];
  const company: string[] = [];
  let kind: Kind = "other";
  for (const line of paragraphs(description)) {
    const h = headingKind(line);
    if (h) kind = h;
    if (!h && kind === "other" && isBoiler(board, line)) company.push(line);
    else own.push(line);
  }
  return { text: own.join("\n"), company_text: company.join("\n") };
}

// ---------- experience ----------

/** Years that describe the company or a contract, not the candidate: never read as experience. */
const NOT_EXPERIENCE =
  /\b(over|more than|for|since|after|in the (last|past)|past)\s+\d{1,3}\+?\s+years\b|\b\d{1,3}[- ]years?[- ](old|heritage|history|legacy|track record|journey|contract|program(me)?|warranty|guarantee)\b|\byears? (old|of age)\b/gi;
const RANGE = /(\d{1,2}(?:\.\d)?)\s*(?:-|–|—|to)\s*(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b/i;
const AT_LEAST =
  /(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:in|of|with|working|building|developing|hands[- ]on|professional|industry|relevant|experience|exp\b|post)/i;

export interface Experience {
  min: number;
  max: number | null;
  source: string;
}

/**
 * Experience asked for: from the title ("5-15 years exp."), else the requirements part, else the
 * rest of the job's own text; first the general rule (a number near "experience"), then two more
 * phrasings ("5–9 years in DevOps", a bare "4-6 years"). Company history never counts.
 */
export function experience(title: string, sec: Sections, own: string): Experience | null {
  const t = title.match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i) ?? title.match(/(\d{1,2})\s*\+\s*(?:years?|yrs?)/i);
  if (t) return { min: Number(t[1]), max: t[2] ? Number(t[2]) : null, source: "title" };
  for (const [text, source] of [
    [sec.required, "requirements"],
    [own, "text"],
  ] as const) {
    if (!text) continue;
    const clean = text.replace(NOT_EXPERIENCE, " ");
    const e = experienceFrom(clean);
    if (e) return { ...e, source };
    const r = clean.match(RANGE);
    if (r && Number(r[1]) <= Number(r[2]) && Number(r[2]) <= 30) return { min: Number(r[1]), max: Number(r[2]), source: `${source}, phrasing` };
    const m = clean.match(AT_LEAST);
    if (m && Number(m[1]) <= 20) return { min: Number(m[1]), max: null, source: `${source}, phrasing` };
  }
  return null;
}

// ---------- level ----------

export const LEVELS = ["intern", "entry", "mid", "senior", "lead", "manager"] as const;
export type Level = (typeof LEVELS)[number];

const LEVEL_WORDS: [Level, RegExp][] = [
  ["intern", /\b(intern|internship|trainee|apprentice(ship)?)\b/i],
  ["manager", /\b(director|head of|head|vp|avp|svp|vice president|chief|cto|ceo|cfo|coo|general manager|engineering manager|people manager)\b/i],
  ["lead", /\b(lead|staff|principal|architect|distinguished|fellow)\b/i],
  ["senior", /\b(senior|sr\.?|snr|deputy manager)\b|\b(engineer|developer|sde|analyst|scientist|consultant)\s*[-–]?\s*(iii|iv|v|3|4|5)\b/i],
  ["mid", /\b(intermediate|mid[- ]level|assistant manager)\b|\b(engineer|developer|sde|analyst|scientist|consultant)\s*[-–]?\s*(ii|2)\b/i],
  [
    "entry",
    /\b(junior|jr\.?|fresher|graduate|grad|entry[- ]level|new grad)\b|\b(engineer|developer|sde|analyst|scientist)\s*[-–]?\s*(i|1)\b|\bassociate\b(?!\s+(director|manager|principal|lead|partner|vice|vp|architect|staff))/i,
  ],
];
// SmartRecruiters' "Executive" level is left out: Indian postings use it for "Operations
// Executive" and "Chef de Partie", not for executives.
const BOARD_LEVEL: [Level, RegExp][] = [
  ["intern", /intern/i],
  ["entry", /entry/i],
  ["mid", /^associate/i],
  ["manager", /director/i],
];

/** Level: the title's own words first, then the experience asked for, then the board's field. */
export function level(title: string, exp: Experience | null, boardLevel: string | null): { value: Level | null; source: string | null } {
  const w = LEVEL_WORDS.find(([, re]) => re.test(title));
  if (w) return { value: w[0], source: "title" };
  if (exp) return { value: exp.min <= 1 ? "entry" : exp.min <= 4 ? "mid" : exp.min <= 7 ? "senior" : "lead", source: "experience" };
  const b = boardLevel ? BOARD_LEVEL.find(([, re]) => re.test(boardLevel)) : undefined;
  if (b) return { value: b[0], source: "board" };
  return { value: null, source: null };
}

// ---------- role ----------

const SOFTWARE_WORDS =
  /\b(software|developer|sde|sdet|programmer|embedded|firmware|devops|data|cloud|full[\s-]?stack|front[\s-]?end|back[\s-]?end|web|mobile|android|ios|api|automation|selenium|it|ai|ml|machine learning|salesforce|sap|digital|cyber|security|network)\b/i;
const NON_SOFTWARE =
  /\b(piping|hvac|civil|structural|mechanical|electrical|construction|site (engineer|supervisor|manager)|bim|plumbing|phe|fps|fire (fighting|protection|safety)|mep|geotech\w*|hydraul\w*|hydrolog\w*|water|wastewater|thermal|power plant|process engineer|manufactur\w*|production|plant|maintenance|tooling|cnc|welding|qa\/qc|qc inspector|quality control|stress engineer|instrumentation|commissioning|surveyor|survey|(cost|quantity) estimat\w*|estimation engineer|draughts\w*|drafts\w*|cad|autocad|revit|interior|landscape|architectural|facade|façade|metallurg\w*|chemical engineer|mining|automotive|vehicle|calibration|mechatronic\w*|tender|bid manager|project engineer|transport planner|traffic|highways?|roads?|pavement|railways?|bridges?|tunnel|transmission line|environmental engineer|sustainability|asset integrity|pipeline engineer|substation|solar|wind|energy engineer)\b/i;

const BACKEND_LANG = /\b(java|python|node(\.?js)?|golang|go(?![\s-]*to[\s-]*market)|\.net|dotnet|php|ruby|rails|scala|rust|c\+\+|c#|elixir|django|spring( boot)?|kotlin)\b/i;
const FRONTEND_TECH = /\b(react(\.?js)?(?!\s*native)|angular|vue(\.?js)?|front[\s-]?end|ui)\b/i;
const DEV_WORD = /\b(developer|engineer|programmer|lead|architect|sde)\b/i;

const ROLE_RULES: [string, RegExp][] = [
  ["full-stack", /full[\s-]?stack|\bmean\b|\bmern\b/i],
  ["mobile", /\bandroid\b|\bios\b|\bmobile\b|\bflutter\b|react native|\bswift(ui)?\b/i],
  ["frontend", /front[\s-]?end|\bui (developer|engineer)|\breact(\.?js)?\b(?!\s*native)|\bangular|\bvue(\.?js)?\b|\bweb (developer|engineer)|javascript developer|shopify developer/i],
  ["backend", /back[\s-]?end|\bapi (developer|engineer)|server[\s-]side|micro-?services/i],
  [
    "data-engineering",
    /data (engineer|architect|platform|warehouse|integration|pipeline)|\betl\b|big data|analytics engineer|databricks|snowflake|informatica|\bdbt\b|hadoop|spark (developer|engineer)|data modell?er|\bmdm\b|sql (server )?developer|\bfabric\b.*data|data.*\bfabric\b/i,
  ],
  [
    "ml-ai",
    /data scien|machine learning|\bml\b|ai\s*\/\s*ml|\bai\b(?=[\s\/-]*(ml|engineer|developer|specialist|scientist|research|architect|lead|platform|automation|solutions?|agents?|application|builder|native|benchmarking|security|infrastructure|product))|deep learning|\bnlp\b|computer vision|\bllms?\b|gen\s?ai|generative|applied scientist|mlops|prompt engineer|conversational ai|(senior |lead |principal )?ai (developer|engineer)/i,
  ],
  [
    "data-analytics",
    /data analy|visuali[sz]ation (analyst|developer|engineer)|business intelligence|\bbi (developer|analyst|engineer|consultant)|power ?bi|tableau|analytics (consultant|analyst|specialist|lead)|business analyst|reporting analyst|mis (analyst|executive)|insights analyst|product analyst|qlik|looker/i,
  ],
  [
    "qa-testing",
    /\bqa\b(?!\s*\/\s*qc)|quality assurance|\btest(ing)? (associate|engineer|analyst|lead|manager|architect|specialist|automation)|\btester\b|automation (test|testing)|\bsdet\b|software (test|quality)|test automation|qa automation|\bsvt\b|performance test|manual test|quality engineer automation/i,
  ],
  [
    "security",
    /cyber|information security|infosec|application security|appsec|cloud security|network security|security (engineer|analyst|architect|specialist|consultant|operations|researcher)|\bsoc\b(?!\s*(design|verification))|penetration|pentest|vulnerability|\biam\b|identity (and|&) access|devsecops|grc analyst/i,
  ],
  [
    "devops-cloud",
    /devops|devsecops|\bsre\b|site reliability|system reliability|platform engineer|cloud (engineer|architect|ops|operations|infrastructure|platform|consultant|administrator|specialist|devops)|infrastructure (engineer|architect|lead)|\bkubernetes\b|network (engineer|administrator|architect)|systems? (administrator|engineer)|sysadmin|linux (admin|engineer)|release engineer|build engineer|it (infrastructure|operations)|\bdba\b|database administrator/i,
  ],
  [
    "embedded-hardware",
    /embedded|firmware|\bvlsi\b|\basic\b|\bfpga\b|\brtl\b|design verification|verification engineer|hardware (design|engineer|developer)|electronics|\bpcb\b|\bhmi\b|autosar|\bbsp\b|\bsoc (design|verification)|silicon|analog|mixed[- ]signal|\bchip\b|board (design|bring)/i,
  ],
  [
    "enterprise-apps",
    /salesforce|\bsap\b|servicenow|workday|oracle (apps|fusion|ebs|developer|cloud|hcm|erp)|dynamics( 365)?|guidewire|power (platform|apps|automate)|sharepoint|mulesoft|\bpega\b|appian|outsystems|genesys|\berp\b|\bcrm (developer|consultant)|agentforce|netsuite/i,
  ],
  [
    "solutions-engineering",
    /solutions? (engineer|architect|consultant)|forward deployed|support engineer|technical support engineer|implementation (engineer|consultant|specialist)|integration (engineer|developer|specialist)|customer engineer|field applications? engineer|technical account manager|sales engineer|pre[- ]sales engineer/i,
  ],
  ["product-project", /product (manager|owner|lead|management|leader|director|head)|\bpm\b|program(me)? manager|project (manager|management)|scrum master|delivery (manager|lead)|\bpmo\b|project coordinator|technical program/i],
  [
    "design",
    /\b(ui|ux|ui\/ux|ux\/ui|product|visual|graphic|interaction|motion|web|brand|communication|creative|game|3d|level|environment|character|instructional|jewell?ery|fashion|textile)\s+designer|\bux\b|\bui\b(?=.*design)|\bdesign (lead|manager|director)\b|illustrator|animator|art director|creative director|video editor|\bdesigner\b/i,
  ],
  [
    "sales-bd",
    /\bsales\b(?! (advisor|associate))|business development|account (executive|manager|director)|\bbdm?\b|\bbde\b|territory|key accounts?|\bkam\b|partnerships?|partner (business|success|account|development|manager)|channel (partner|sales|manager)|inside sales|relationship manager|merchant (acquisition|onboarding)|lead generation|area (sales )?manager|go[- ]to[- ]market|\bgtm\b/i,
  ],
  [
    "marketing-content",
    /marketing|\bcontent\b|\bseo\b|\bsem\b|social media|brand (manager|executive|strategist)|growth (manager|marketer|lead)|communications|public relations|\bpr\b|copywrit|\beditor\b|journalist|community (manager|lead)|campaign|media (buyer|planner)|influencer/i,
  ],
  [
    "hr-recruiting",
    /recruit|talent (acquisition|partner|sourcer|discovery|management)|sourcer|\bhr\b|\bhrbp\b|human resources|people (partner|operations|team|business partner)|payroll|employee (experience|relations|engagement)|compensation|learning (and|&) development|\bl&d\b/i,
  ],
  [
    "finance-accounting",
    /financ|accountant|accounting|\baudit|\btax\b|treasury|controller|fp&a|billing|actuar|credit (analyst|manager|risk)|investment|equity research|wealth|banking|underwrit|\br2r\b|\bp2p\b|\bo2c\b|procure to pay|ar\/ap|bookkeep|chartered|payable|receivable|revenue (analyst|accountant)|fund (accountant|manager)|\bvaluation|reconciliation|claims|insurance/i,
  ],
  [
    "operations-supply-chain",
    /\boperations\b|supply chain|logistic|procurement|purchas|warehouse|inventory|\bplanner\b|planning (manager|executive|analyst)|fleet|dispatch|category (manager|lead|executive)|vendor|sourcing (manager|specialist)|(import|export) (manager|executive|documentation)|merchandis|\behs\b|\bhse\b|\bsafety\b|facilit(y|ies)|last mile|hub (manager|in[- ]charge)/i,
  ],
  [
    "customer-support",
    /customer (support|service|success|experience|care|relations)|support (executive|associate|representative|specialist|agent|analyst)|call cent|contact cent|client (service|success|support|servicing)|help ?desk|service desk|technical support representative|\bcsm\b|guest relations/i,
  ],
  [
    "legal-compliance",
    /legal|counsel|compliance|paralegal|lawyer|advocate|\brisk\b|regulatory|company secretary|corporate secretary|contract (manager|specialist|administrator)|governance|\bkyc\b|\baml\b|fraud|privacy/i,
  ],
  [
    "hospitality-retail",
    /\bchef\b|\bcommis\b|\bcook\b|kitchen|housekeep|front office|guest service|restaurant|hotel|\bf&b\b|food (and|&) beverage|banquet|bartender|barista|steward|room division|concierge|sales (advisor|associate)|store (manager|associate|executive)|retail|cashier|visual merchandis|spa (therapist|manager)|reservations?\b/i,
  ],
  [
    "healthcare-life-sciences",
    /nurse|nursing|doctor|physician|pharmac|clinical|medical|healthcare|therap|laborator|\blab\b|chemist|biolog|\bhplc\b|microbiolog|pathology|radiolog|dentist|dental|patient|biostatist|regulatory affairs|\bdrug\b|vaccine|diagnostic|(?<!data |applied )scientist/i,
  ],
  ["education-training", /teacher|tutor|trainer|instructor|faculty|lecturer|professor|curriculum|academic|e-learning|educator|teaching/i],
  ["consulting-strategy", /strategy|strategic|management consult|advisory|transformation (consultant|manager|lead)|business consultant/i],
  [
    "admin-office",
    /\badmin\b|administrative|office (manager|assistant|administrator|coordinator)|executive assistant|personal assistant|receptionist|front desk|data entry|(?<!company |corporate )secretary/i,
  ],
];
const SOFTWARE_GENERAL = /software|developer|\bsde\b|programmer|programming|technical staff|\bmts\b|application (developer|engineer)|\bswe\b|engineering (intern|graduate)/i;
const TECH = new Set([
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
const DEPARTMENTS: [string, RegExp][] = [
  ["sales-bd", /\bsales\b|business development/i],
  ["marketing-content", /marketing|communications/i],
  ["finance-accounting", /financ|accounting/i],
  ["hr-recruiting", /human resources|\bhr\b|people|talent/i],
  ["customer-support", /customer (service|support|success|experience|care)/i],
  ["legal-compliance", /legal|compliance/i],
  ["operations-supply-chain", /operations|supply chain|logistics/i],
  ["product-project", /product management/i],
];

/** Every role tag a job can carry. */
export const ROLES = [...ROLE_RULES.map(([r]) => r), "software-general", "engineering-non-software"];

/** Roles near a role: shown as partial matches for a search for the role. */
export const RELATED: Record<string, string[]> = {
  "full-stack": ["backend", "frontend"],
  "software-general": ["backend", "frontend", "full-stack"],
  "solutions-engineering": ["backend"],
  "enterprise-apps": ["backend"],
  mobile: ["frontend"],
  "data-engineering": ["data-analytics", "backend"],
  "data-analytics": ["data-engineering"],
  "devops-cloud": ["security"],
  security: ["devops-cloud"],
};
/** Umbrella roles a caller can ask for, and the roles they cover fully and in part. */
export const UMBRELLA: Record<string, { strong: string[]; partial: string[] }> = {
  software: {
    strong: ["backend", "frontend", "full-stack", "mobile", "software-general"],
    partial: ["embedded-hardware", "data-engineering", "ml-ai", "devops-cloud", "qa-testing", "enterprise-apps", "solutions-engineering"],
  },
};
/** The role names search accepts: every tag, and the umbrellas. */
export const SEARCH_ROLES = [...Object.keys(UMBRELLA), ...ROLES];

/**
 * Role tags from the title; the job's skills and the board's department settle titles the words
 * cannot ("Lead Engineer", "Quality Engineer"). Non-software engineering words (piping, BIM,
 * QA/QC, HVAC…) keep a title out of the software roles unless it names software outright.
 */
export function roles(title: string, department: string | null, ownSkills: string[]) {
  const nonSoftware = NON_SOFTWARE.test(title) && !SOFTWARE_WORDS.test(title);
  const found: { role: string; source: string }[] = [];
  const add = (role: string, source: string) => {
    if (!found.some((f) => f.role === role)) found.push({ role, source });
  };
  for (const [role, re] of ROLE_RULES) {
    if (nonSoftware && (TECH.has(role) || role === "design")) continue;
    if (re.test(title)) add(role, "title");
  }
  if (!nonSoftware) {
    const backendLang = BACKEND_LANG.test(title) && DEV_WORD.test(title);
    if (backendLang && FRONTEND_TECH.test(title)) add("full-stack", "title: backend and frontend tech");
    else if (backendLang && !found.some((f) => ["mobile", "data-engineering", "ml-ai", "enterprise-apps", "embedded-hardware"].includes(f.role))) add("backend", "title: backend language");
    if (/quality engineer/i.test(title) && !found.some((f) => f.role === "qa-testing") && ownSkills.length >= 2) add("qa-testing", "title + software skills");
    if (!found.some((f) => TECH.has(f.role))) {
      if (SOFTWARE_GENERAL.test(title)) add("software-general", "title");
      else if (/\bengineer\b/i.test(title) && ownSkills.length >= 2 && !found.length) add("software-general", "title + software skills");
    }
  }
  if (nonSoftware) add("engineering-non-software", "title");
  if (!found.length && department) {
    const d = DEPARTMENTS.find(([, re]) => re.test(department));
    if (d) add(d[0], "department");
  }
  const tags = found.map((f) => f.role);
  const related = [...new Set(tags.flatMap((r) => RELATED[r] ?? []))].filter((r) => !tags.includes(r));
  return { roles: tags, related, tech: tags.some((r) => TECH.has(r)), sources: found };
}

// ---------- skills ----------

/** Skill → pattern (with synonyms). Ambiguous words only in safe forms: Go as "Golang" or "Go," / "Go/"…, REST in capitals, Excel not "excel at". */
export const SKILLS: Record<string, RegExp> = {
  java: /\bjava\b(?!\s*script)/i,
  python: /\bpython\b/i,
  javascript: /\bjavascript\b|\bjs\b/i,
  typescript: /\btypescript\b/i,
  go: /\bgolang\b|\bGo\b(?=\s*(,|\/|\)|and\b|or\b|developer|engineer|programming|language|microservices))/,
  rust: /\brust\b(?!\s*(proof|resist))/i,
  "c++": /\bc\+\+/i,
  "c#": /\bc#/i,
  ".net": /\.net\b|\bdotnet\b|asp\.net/i,
  kotlin: /\bkotlin\b/i,
  swift: /\bswift\b(?!\s*(code|transfer|message))/i,
  "objective-c": /objective[- ]c\b/i,
  php: /\bphp\b/i,
  ruby: /\bruby\b/i,
  scala: /\bscala\b/i,
  dart: /\bdart\b/i,
  elixir: /\belixir\b/i,
  shell: /\b(bash|shell script(ing)?|powershell)\b/i,
  sql: /\bsql\b/i,
  "pl/sql": /\bpl\s*\/\s*sql\b/i,
  "spring boot": /\bspring\s*boot\b/i,
  spring: /\bspring (framework|mvc|cloud|security)\b|\bspring\b(?=\s*(,|\/|and\b))/i,
  hibernate: /\bhibernate\b/i,
  django: /\bdjango\b/i,
  flask: /\bflask\b/i,
  fastapi: /\bfastapi\b/i,
  "node.js": /\bnode(\.?js)?\b/i,
  express: /\bexpress(\.?js)?\b(?=\s*(,|\/|and\b|framework))/i,
  nestjs: /\bnest\.?js\b/i,
  rails: /\brails\b/i,
  laravel: /\blaravel\b/i,
  graphql: /\bgraphql\b/i,
  "rest api": /\bREST(ful)?\b|\brestful\b/,
  grpc: /\bgrpc\b/i,
  microservices: /\bmicro-?services?\b/i,
  react: /\breact(\.?js)?\b(?!\s*native)/i,
  angular: /\bangular(js)?\b/i,
  vue: /\bvue(\.?js)?\b/i,
  "next.js": /\bnext\.?js\b/i,
  redux: /\bredux\b/i,
  html: /\bhtml5?\b/i,
  css: /\bcss3?\b/i,
  tailwind: /\btailwind\b/i,
  android: /\bandroid\b/i,
  ios: /\bios\b/i,
  flutter: /\bflutter\b/i,
  "react native": /\breact native\b/i,
  postgresql: /\bpostgre(s|sql)\b/i,
  mysql: /\bmysql\b/i,
  mongodb: /\bmongo(db)?\b/i,
  redis: /\bredis\b/i,
  cassandra: /\bcassandra\b/i,
  elasticsearch: /\belastic\s*search\b|\bopensearch\b/i,
  dynamodb: /\bdynamo\s*db\b/i,
  "sql server": /\bsql server\b|\bmssql\b/i,
  snowflake: /\bsnowflake\b/i,
  databricks: /\bdatabricks\b/i,
  bigquery: /\bbig\s*query\b/i,
  redshift: /\bredshift\b/i,
  kafka: /\bkafka\b/i,
  rabbitmq: /\brabbit\s*mq\b/i,
  spark: /\bspark\b/i,
  hadoop: /\bhadoop\b/i,
  airflow: /\bairflow\b/i,
  dbt: /\bdbt\b/i,
  etl: /\betl\b|\belt\b/i,
  pandas: /\bpandas\b/i,
  numpy: /\bnumpy\b/i,
  "machine learning": /\bmachine learning\b|\bml\b/i,
  "deep learning": /\bdeep learning\b/i,
  nlp: /\bnlp\b|natural language processing/i,
  "computer vision": /\bcomputer vision\b/i,
  llm: /\bllms?\b|large language models?/i,
  "generative ai": /\bgen\s?ai\b|generative ai/i,
  rag: /\brag\b|retrieval[- ]augmented/i,
  langchain: /\blangchain\b|\blanggraph\b/i,
  pytorch: /\bpytorch\b/i,
  tensorflow: /\btensorflow\b/i,
  "scikit-learn": /\bscikit|sklearn\b/i,
  mlops: /\bmlops\b/i,
  aws: /\baws\b|amazon web services/i,
  azure: /\bazure\b/i,
  gcp: /\bgcp\b|google cloud/i,
  docker: /\bdocker\b/i,
  kubernetes: /\bkubernetes\b|\bk8s\b/i,
  terraform: /\bterraform\b/i,
  ansible: /\bansible\b/i,
  jenkins: /\bjenkins\b/i,
  "ci/cd": /\bci\s*\/\s*cd\b/i,
  "github actions": /\bgithub actions\b/i,
  linux: /\blinux\b/i,
  helm: /\bhelm\b/i,
  prometheus: /\bprometheus\b/i,
  grafana: /\bgrafana\b/i,
  git: /\bgit\b/i,
  selenium: /\bselenium\b/i,
  cypress: /\bcypress\b/i,
  playwright: /\bplaywright\b/i,
  appium: /\bappium\b/i,
  junit: /\bjunit\b/i,
  pytest: /\bpytest\b/i,
  jmeter: /\bjmeter\b/i,
  postman: /\bpostman\b/i,
  siem: /\bsiem\b/i,
  vapt: /\bvapt\b/i,
  owasp: /\bowasp\b/i,
  rtos: /\brtos\b/i,
  verilog: /\b(system)?verilog\b/i,
  vhdl: /\bvhdl\b/i,
  autosar: /\bautosar\b/i,
  "embedded c": /\bembedded c\b/i,
  salesforce: /\bsalesforce\b/i,
  apex: /\bapex\b/i,
  sap: /\bsap\b/i,
  servicenow: /\bservicenow\b/i,
  "power bi": /\bpower\s?bi\b/i,
  tableau: /\btableau\b/i,
  excel: /\b(ms |microsoft |advanced )?excel\b(?!\s+(at|in)\b)/i,
  figma: /\bfigma\b/i,
  photoshop: /\bphotoshop\b/i,
  jira: /\bjira\b/i,
};
export const SKILL_NAMES = Object.keys(SKILLS);

/** Other names a caller may use for a skill. */
export const SKILL_ALIASES: Record<string, string> = {
  golang: "go",
  node: "node.js",
  nodejs: "node.js",
  k8s: "kubernetes",
  spring: "spring boot",
  genai: "generative ai",
  "gen ai": "generative ai",
  ml: "machine learning",
  dotnet: ".net",
  "react.js": "react",
  reactjs: "react",
  postgres: "postgresql",
};

/**
 * Skills the job names, from its title and own text: "required" when in the title or under a
 * requirements heading, "nice" when only under a nice-to-have heading, "mentioned" otherwise.
 */
export function skills(title: string, sec: Sections, own: string) {
  const required: string[] = [];
  const nice: string[] = [];
  const mentioned: string[] = [];
  for (const [name, re] of Object.entries(SKILLS)) {
    if (re.test(title) || re.test(sec.required)) required.push(name);
    else if (re.test(sec.nice)) nice.push(name);
    else if (re.test(own)) mentioned.push(name);
  }
  return { required, nice, mentioned, all: [...required, ...nice, ...mentioned] };
}

// ---------- workplace, employment type ----------

/** remote, hybrid or onsite: the board's own field first, then the title and location words. */
export function workplace(boardField: string | null, location: string, title: string): { value: Workplace | null; source: string | null } {
  const f = String(boardField ?? "").toLowerCase();
  if (/hybrid/.test(f)) return { value: "hybrid", source: "board" };
  if (/remote/.test(f)) return { value: "remote", source: "board" };
  if (/on[- ]?site|in[- ]?office|office/.test(f)) return { value: "onsite", source: "board" };
  const t = `${title} ${location}`.toLowerCase();
  if (/\bhybrid\b/.test(t)) return { value: "hybrid", source: "text" };
  if (/\b(in[- ]office|on[- ]?site|wfo|work from office)\b/.test(t)) return { value: "onsite", source: "text" };
  if (/\b(remote|wfh|work from home|anywhere)\b/.test(t)) return { value: "remote", source: "text" };
  return { value: null, source: null };
}

export const EMPLOYMENT_TYPES = ["full-time", "part-time", "contract", "internship"] as const;

/**
 * internship, part-time, contract or full-time: the title's words win over the board's field. Some
 * boards label every job "Internship" (SpaceX_Global's Regional Director, 8+ years): the board's
 * label counts only when the title is not senior and the job asks for at most a year.
 */
export function employmentType(boardField: string | null, title: string, exp: Experience | null): string | null {
  const t = title.toLowerCase();
  const f = String(boardField ?? "").toLowerCase();
  if (/\b(intern|internship|apprentice(ship)?)\b/.test(t)) return "internship";
  if (/intern/.test(f)) return /\b(senior|sr|lead|staff|principal|manager|director|head|vp|architect|executive)\b/.test(t) || (exp?.min ?? 0) > 1 ? null : "internship";
  if (/\bpart[- ]time\b/.test(t) || /part/.test(f)) return "part-time";
  if (/\b(contract|contractor|freelance|temporary|fixed[- ]term)\b/.test(t) || /contract|temporary|freelance/.test(f)) return "contract";
  if (/full|permanent|regular/.test(f)) return "full-time";
  return f || null;
}

// ---------- folding repeats ----------

const PLACE_WORDS =
  /^(india|remote|hybrid|onsite|on-site|wfh|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|delhi|new delhi|gurugram|gurgaon|noida|kolkata|ahmedabad|kochi|coimbatore|jaipur|chandigarh|indore|thane|navi mumbai|trivandrum|thiruvananthapuram|vadodara|mohali|nagpur|lucknow|bhubaneswar|mysuru|mysore|ncr|pan india|all cities)$/i;

/**
 * Same company, the same title apart from codes, brackets and place names, and the same skills: one
 * opening shown once, with all its cities.
 * - Underscores separate a title's parts too: "Personal Banker-Inbound_Mumbai" and
 *   "Sky VRM_Sky Channel_0206_1461_1089222" (one vacancy each, posted per branch) fold.
 * - The skills the job names are part of the key, so a reused title for different jobs
 *   ("Developer L4" asking Java, and asking SAP ABAP) stays apart, while copies of one opening whose
 *   wording differs a little still fold (found 2026-12-06 on Wipro's and Kotak's boards; hashing the
 *   whole text split real copies and lowered the eval).
 */
export function foldKey(company: string, title: string, skills: string[] = []): string {
  const t = title
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\br\d{5,}\b|\bref\w*\d+\w*|\b\d{4,}\b/g, " ")
    .replace(/\b(sr|snr)\.?(?=\s)/g, "senior")
    .split(/\s*[-–|,@/_]\s*/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s && !PLACE_WORDS.test(s) && !/^\d+$/.test(s))
    .join(" ");
  const sk = [...new Set(skills)].sort().join(",");
  return `${company.toLowerCase().trim()}|${t}${sk ? `|${sk}` : ""}`;
}

// ---------- every field for one job ----------

export interface Extracted {
  own_text: string;
  requirements: string;
  has_headings: boolean;
  exp_min: number | null;
  exp_max: number | null;
  exp_source: string | null;
  level: Level | null;
  level_source: string | null;
  roles: string[];
  related_roles: string[];
  tech: boolean;
  role_source: string | null;
  skills: string[];
  skills_required: string[];
  skills_nice: string[];
  workplace: Workplace | null;
  workplace_source: string | null;
  employment_type: string | null;
  fold_key: string;
  rules_version: number;
  /** A walk-in drive, and the days it names (src/walkin.ts). */
  walk_in: boolean;
  walk_in_dates: string[];
}

/** The board a job belongs to, as boilerplate is kept: "greenhouse/acme". */
export const boardKey = (j: { ats: string; slug: string }) => `${j.ats}/${j.slug}`;

/** Every field for one job, given its board's boilerplate test. */
export function extract(job: Job, isBoiler: IsBoiler): Extracted {
  const board = boardKey(job);
  const sec = sections(board, job.description, isBoiler);
  const own = [sec.required, sec.nice, sec.other].filter(Boolean).join("\n");
  // Bosch writes titles with underscores ("BGSW_2026_SAP_CONTROLLING_SME"): read them as spaces.
  const title = job.title.replace(/_+/g, " ");
  const exp = experience(title, sec, own);
  const sk = skills(title, sec, own);
  const lvl = level(title, exp, job.seniority);
  const r = roles(title, job.department, sk.all);
  const wp = workplace(job.workplace, job.location, title);
  return {
    own_text: own,
    requirements: [sec.required, sec.nice].filter(Boolean).join("\n"),
    has_headings: sec.headings > 0,
    exp_min: exp?.min ?? null,
    exp_max: exp?.max ?? null,
    exp_source: exp?.source ?? null,
    level: lvl.value,
    level_source: lvl.source,
    roles: r.roles,
    related_roles: r.related,
    tech: r.tech,
    role_source: r.sources.map((s) => `${s.role}: ${s.source}`).join("; ") || null,
    skills: sk.all,
    skills_required: sk.required,
    skills_nice: sk.nice,
    workplace: wp.value,
    workplace_source: wp.source,
    employment_type: employmentType(job.employment_type, title, exp),
    fold_key: foldKey(job.company, job.title, sk.all),
    rules_version: RULES_VERSION,
    ...walkIn(job.title, own, job.published_at),
  };
}
