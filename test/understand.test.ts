import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chipsFor,
  CITY_ALIASES,
  compose,
  EXAMPLES,
  LONE_SKIP,
  NO_FIELDS,
  pickExamples,
  rewrite,
  ROLE_WORDS,
  SKILL_ALIASES,
  slugify,
  tidy,
  understand,
  vocabulary,
  withoutChip,
  type Fields,
} from "../lib/understand.ts";
import { parseState, type FilterOptions } from "../lib/search-state.ts";
import { EMPLOYMENT_TYPES, LEVELS, SKILL_ALIASES as SEARCH_SKILL_ALIASES, SKILL_NAMES } from "../src/extract.ts";
import { canonicalCity, CITY_NAMES } from "../src/india.ts";
import { citySlug, ROLE_LABELS, roleLabel, SITE_ROLES } from "../src/site.ts";

// The options the home page passes when the index cannot be read (lib/data.ts getFilterOptions), without counts.
const OPTIONS: FilterOptions = {
  roles: SITE_ROLES.map((r) => ({ value: r, label: roleLabel(r) })),
  cities: CITY_NAMES.map((n) => ({ value: citySlug(n), label: n })),
  skills: [...SKILL_NAMES].sort(),
  types: [...EMPLOYMENT_TYPES],
  levels: [...LEVELS],
};
const V = vocabulary(OPTIONS);
const read = (text: string) => understand(text, V).fields;
const F = (f: Partial<Fields>): Fields => ({ ...NO_FIELDS, ...f });

test("the examples on the page read as intended", () => {
  assert.deepEqual(read("backend in Pune, 3 years"), F({ role: "backend", city: "pune", years: "3" }));
  assert.deepEqual(read("remote data analyst"), F({ remote: true, role: "data-analytics" }));
  assert.deepEqual(read("internships in Bengaluru"), F({ type: "internship", city: "bengaluru" }));
  assert.deepEqual(read("react native"), F({ skills: ["react native"] }));
  assert.deepEqual(read("Frontend in Bengaluru"), F({ role: "frontend", city: "bengaluru" }));
  assert.deepEqual(read("Remote data jobs"), F({ remote: true, q: "data" }));
  assert.deepEqual(read("Internships"), F({ type: "internship" }));
  assert.deepEqual(read("Freshers in Hyderabad"), F({ years: "0", city: "hyderabad" }));
  assert.deepEqual(read("Product managers in Gurugram"), F({ role: "product-project", city: "gurugram" }));
  for (const e of EXAMPLES) assert.ok(understand(e, V).parts.some((p) => p.field !== "q"), e);
});

test("cities: canonical names, old names, two-word names, any case and punctuation", () => {
  const city = (t: string) => read(t).city;
  assert.equal(city("bangalore"), "bengaluru");
  assert.equal(city("Banglore"), "bengaluru");
  assert.equal(city("BLR"), "bengaluru");
  assert.equal(city("gurgaon"), "gurugram");
  assert.equal(city("Bombay"), "mumbai");
  assert.equal(city("Navi Mumbai"), "navi-mumbai");
  assert.equal(city("new delhi"), "delhi");
  assert.equal(city("Delhi NCR"), "delhi");
  assert.equal(city("greater noida"), "noida");
  assert.equal(city("secunderabad"), "hyderabad");
  assert.equal(city("madras"), "chennai");
  assert.equal(city("calcutta"), "kolkata");
  assert.equal(city("trivandrum"), "thiruvananthapuram");
  assert.equal(city("vizag"), "visakhapatnam");
  assert.equal(city("Chhatrapati Sambhajinagar"), "aurangabad");
  assert.equal(city("jobs in Pune."), "pune");
  assert.equal(city("bangalore's startups"), "bengaluru");
  assert.equal(city("pune-based"), "pune");
  // Every city the index knows, by its own name.
  for (const n of CITY_NAMES) assert.equal(city(n), citySlug(n), n);
  for (const n of CITY_NAMES) assert.equal(city(n.toUpperCase()), citySlug(n), n);
});

test("every city alias is the city src/india.ts makes of it, and the slugs are src/site.ts's", () => {
  // Short forms people type that job locations do not use.
  const onlyTyped = ["bengalore", "blr", "hyd"];
  for (const [alias, name] of Object.entries(CITY_ALIASES)) {
    if (!onlyTyped.includes(alias)) assert.equal(canonicalCity(alias), name, alias);
    assert.ok(CITY_NAMES.includes(name), name);
  }
  for (const n of [...CITY_NAMES, "Procter & Gamble", "São Paulo", "it's"]) assert.equal(slugify(n), citySlug(n), n);
});

test("a city the options do not list is not a city; the plain vocabulary knows every one", () => {
  const few = vocabulary({ ...OPTIONS, cities: [{ value: "pune", label: "Pune", count: 3 }] });
  assert.deepEqual(understand("mumbai backend", few).fields, F({ q: "mumbai", role: "backend" }));
  assert.equal(understand("in Pune", few).fields.city, "pune");
  assert.equal(understand("in Mysore").fields.city, "mysuru");
  assert.equal(understand("Navi Mumbai").fields.city, "navi-mumbai");
});

test("years: numbers, ranges, caps, words and freshers", () => {
  const y = (t: string) => read(t).years;
  assert.equal(y("3 years"), "3");
  assert.equal(y("3+ yrs"), "3");
  assert.equal(y("3 + yrs"), "3");
  assert.equal(y("3plus years"), "3");
  assert.equal(y("5 years of experience"), "5");
  assert.equal(y("4 yoe"), "4");
  assert.equal(y("2y"), "2");
  assert.equal(y("6 exp"), "6");
  assert.equal(y("1 year"), "1");
  assert.equal(y("two years"), "2");
  assert.equal(y("1.5 years"), "1");
  assert.equal(y("2-4 years"), "4");
  assert.equal(y("2 – 4 yrs"), "4");
  assert.equal(y("1 to 3 years experience"), "3");
  assert.equal(y("up to 5 years"), "5");
  assert.equal(y("upto 5 yrs"), "5");
  assert.equal(y("max 4 years"), "4");
  assert.equal(y("under 2 years"), "1");
  assert.equal(y("less than 1 year"), "0");
  assert.equal(y("with 3 years experience"), "3");
  assert.equal(y("experience: 7 years"), "7");
  assert.equal(y("fresher"), "0");
  assert.equal(y("Freshers"), "0");
  assert.equal(y("entry level"), "0");
  assert.equal(y("entry-level"), "0");
  assert.equal(y("no experience"), "0");
  assert.equal(y("new grads"), "0");
  assert.equal(y("30 years"), "30");
  // Not years.
  assert.equal(y("50 years"), "");
  assert.equal(y("web3"), "");
  assert.equal(y("3d artist"), "");
  assert.equal(y("s3 and 5g"), "");
  assert.equal(y("team of 3"), "");
  assert.deepEqual(read("web3 3d"), F({ q: "web3 3d" }));
  // The first said wins; a second is taken with it rather than left as words.
  assert.deepEqual(read("3 years, maybe 5 years"), F({ years: "3", q: "maybe" }));
  assert.deepEqual(read("fresher with 2 years"), F({ years: "0" }));
});

test("roles: labels and the common words for each", () => {
  const role = (t: string) => read(t).role;
  const cases: [string, string][] = [
    ["backend", "backend"],
    ["back-end developer", "backend"],
    ["Backend engineers", "backend"],
    ["frontend", "frontend"],
    ["front end", "frontend"],
    ["web developer", "frontend"],
    ["full stack", "full-stack"],
    ["full-stack", "full-stack"],
    ["fullstack", "full-stack"],
    ["MERN stack", "full-stack"],
    ["backend and frontend", "full-stack"],
    ["mobile app developer", "mobile"],
    ["devops", "devops-cloud"],
    ["DevOps engineer", "devops-cloud"],
    ["SRE", "devops-cloud"],
    ["cloud engineer", "devops-cloud"],
    ["data engineer", "data-engineering"],
    ["data engineering", "data-engineering"],
    ["big data", "data-engineering"],
    ["data analyst", "data-analytics"],
    ["data analysts", "data-analytics"],
    ["business analyst", "data-analytics"],
    ["ML/AI", "ml-ai"],
    ["AI/ML", "ml-ai"],
    ["machine learning", "ml-ai"],
    ["data scientist", "ml-ai"],
    ["AI engineer", "ml-ai"],
    ["QA", "qa-testing"],
    ["tester", "qa-testing"],
    ["test automation", "qa-testing"],
    ["SDET", "qa-testing"],
    ["cyber security", "security"],
    ["cybersecurity", "security"],
    ["penetration testing", "security"],
    ["embedded", "embedded-hardware"],
    ["VLSI", "embedded-hardware"],
    ["solutions architect", "solutions-engineering"],
    ["pre-sales", "solutions-engineering"],
    ["product manager", "product-project"],
    ["product managers", "product-project"],
    ["PM", "product-project"],
    ["project manager", "product-project"],
    ["scrum master", "product-project"],
    ["designer", "design"],
    ["UI/UX", "design"],
    ["UX designer", "design"],
    ["product designer", "design"],
    ["sales", "sales-bd"],
    ["business development", "sales-bd"],
    ["lead generation", "sales-bd"],
    ["marketing", "marketing-content"],
    ["digital marketing", "marketing-content"],
    ["content writer", "marketing-content"],
    ["SEO", "marketing-content"],
    ["HR", "hr-recruiting"],
    ["recruiter", "hr-recruiting"],
    ["talent acquisition", "hr-recruiting"],
    ["finance", "finance-accounting"],
    ["chartered accountant", "finance-accounting"],
    ["accountant", "finance-accounting"],
    ["FP&A", "finance-accounting"],
    ["supply chain", "operations-supply-chain"],
    ["customer support", "customer-support"],
    ["customer success", "customer-support"],
    ["legal", "legal-compliance"],
    ["hotel", "hospitality-retail"],
    ["nurse", "healthcare-life-sciences"],
    ["teacher", "education-training"],
    ["consulting", "consulting-strategy"],
    ["executive assistant", "admin-office"],
    ["civil engineer", "engineering-non-software"],
    ["software engineer", "software"],
    ["SDE", "software"],
    ["developer", "software"],
    ["programmers", "software"],
    ["backend software engineer", "backend"],
    ["software backend", "backend"],
  ];
  for (const [t, r] of cases) assert.equal(role(t), r, t);
  // Each role's labels on the page, and how compose() writes it.
  for (const o of OPTIONS.roles) {
    assert.equal(role(o.label), o.value, o.label);
    assert.equal(role(ROLE_WORDS[o.value]![0]!), o.value, o.value);
  }
});

test("every role the site knows has words, and every word belongs to a role the site knows", () => {
  assert.deepEqual(Object.keys(ROLE_WORDS).sort(), [...SITE_ROLES].sort());
  assert.deepEqual(Object.keys(ROLE_LABELS).sort(), [...SITE_ROLES].sort());
});

test("a role the options leave out is searched as words", () => {
  const v = vocabulary({ ...OPTIONS, roles: OPTIONS.roles.filter((r) => r.value !== "design") });
  assert.deepEqual(understand("designer in Pune", v).fields, F({ q: "designer", city: "pune" }));
});

test("a second role, city, level or type is searched as words", () => {
  assert.deepEqual(read("backend or devops"), F({ role: "backend", q: "devops" }));
  assert.deepEqual(read("pune or mumbai"), F({ city: "pune", q: "mumbai" }));
  assert.deepEqual(read("senior or lead"), F({ level: "senior", q: "lead" }));
  assert.deepEqual(read("contract or internship"), F({ type: "contract", q: "internship" }));
  assert.deepEqual(read("pune pune"), F({ city: "pune" }));
});

test("skills: names, other names, symbols, and the ones too common to take alone", () => {
  const skills = (t: string) => read(t).skills;
  assert.deepEqual(skills("java"), ["java"]);
  assert.deepEqual(skills("Java, Spring Boot and Kafka"), ["java", "spring boot", "kafka"]);
  assert.deepEqual(skills("golang k8s nodejs postgres"), ["go", "kubernetes", "node.js", "postgresql"]);
  assert.deepEqual(skills("c++ and c#"), ["c++", "c#"]);
  assert.deepEqual(skills(".NET developer"), [".net"]);
  assert.deepEqual(skills("node.js"), ["node.js"]);
  assert.deepEqual(skills("Node.js."), ["node.js"]);
  assert.deepEqual(skills("CI/CD"), ["ci/cd"]);
  assert.deepEqual(skills("pl/sql"), ["pl/sql"]);
  assert.deepEqual(skills("objective-c"), ["objective-c"]);
  assert.deepEqual(skills("scikit-learn"), ["scikit-learn"]);
  assert.deepEqual(skills("sql server"), ["sql server"]);
  assert.deepEqual(skills("power bi and excel"), ["power bi", "excel"]);
  assert.deepEqual(skills("react native"), ["react native"]);
  assert.deepEqual(skills("reactjs"), ["react"]);
  assert.deepEqual(skills("LLMs"), ["llm"]);
  assert.deepEqual(skills("gen ai"), ["generative ai"]);
  assert.deepEqual(skills("java java"), ["java"]);
  // "go", "shell" and "express" only by their other names.
  assert.deepEqual(read("go"), F({ q: "go" }));
  assert.deepEqual(read("shell"), F({ q: "shell" }));
  assert.deepEqual(skills("bash"), ["shell"]);
  assert.deepEqual(skills("express.js"), ["express"]);
  // A skill name that is also a role is the role.
  assert.deepEqual(read("machine learning"), F({ role: "ml-ai" }));
  // No more than the search takes; the rest are words.
  assert.deepEqual(read("java python sql kafka redis docker aws react vue"), F({ skills: ["java", "python", "sql", "kafka", "redis", "docker", "aws", "react"], q: "vue" }));
  // Without a skills list, they are words.
  assert.deepEqual(understand("java").fields, F({ q: "java" }));
});

test("every skill reads as itself, and every other name as the skill the search would make of it", () => {
  for (const s of SKILL_NAMES) {
    if (s === "machine learning") continue;
    assert.deepEqual(read(s in LONE_SKIP ? LONE_SKIP[s]! : s).skills, [s], s);
  }
  for (const [alias, s] of Object.entries(SKILL_ALIASES)) {
    assert.ok(SKILL_NAMES.includes(s), `${alias} → ${s}`);
    assert.deepEqual(read(alias).skills, [s], alias);
  }
  for (const [alias, s] of Object.entries(SEARCH_SKILL_ALIASES)) {
    // The search's own: "ml" is the role here, and "spring" a skill name of its own.
    if (alias === "ml" || alias === "spring") continue;
    assert.deepEqual(read(alias).skills, [s], alias);
  }
});

test("remote, employment type and level", () => {
  assert.equal(read("remote").remote, true);
  assert.equal(read("fully remote").remote, true);
  assert.equal(read("work from home").remote, true);
  assert.equal(read("work-from-home").remote, true);
  assert.equal(read("WFH").remote, true);
  assert.equal(read("remote only, remote").remote, true);
  assert.deepEqual(read("hybrid"), F({ q: "hybrid" }));
  assert.equal(read("intern").type, "internship");
  assert.equal(read("summer internships").type, "internship");
  assert.equal(read("part-time").type, "part-time");
  assert.equal(read("part time").type, "part-time");
  assert.equal(read("freelance").type, "contract");
  assert.equal(read("full time").type, "full-time");
  assert.equal(read("senior").level, "senior");
  assert.equal(read("Sr. backend").level, "senior");
  assert.equal(read("junior").level, "entry");
  assert.equal(read("mid-level").level, "mid");
  assert.equal(read("tech lead").level, "lead");
  assert.equal(read("engineering manager").level, "manager");
  assert.equal(read("intern level").level, "intern");
  assert.equal(read("full stack").type, "");
});

test("whole sentences, the way people type them", () => {
  assert.deepEqual(read("senior java developer in bangalore with 5+ years"), F({ level: "senior", skills: ["java"], city: "bengaluru", years: "5" }));
  assert.deepEqual(read("I am looking for a remote React job"), F({ remote: true, skills: ["react"] }));
  assert.deepEqual(read("payments backend in Pune"), F({ q: "payments", role: "backend", city: "pune" }));
  assert.deepEqual(read("Payments Razorpay"), F({ q: "Payments Razorpay" }));
  assert.deepEqual(read("jobs in india"), F({}));
  assert.deepEqual(read("data analyst jobs for freshers in gurgaon"), F({ role: "data-analytics", years: "0", city: "gurugram" }));
  assert.deepEqual(read("python developer, 2-3 yrs, hyderabad"), F({ skills: ["python"], years: "3", city: "hyderabad" }));
  assert.deepEqual(read("UI/UX designer internship mumbai"), F({ role: "design", type: "internship", city: "mumbai" }));
  assert.deepEqual(read("devops aws kubernetes chennai 4 years"), F({ role: "devops-cloud", skills: ["aws", "kubernetes"], city: "chennai", years: "4" }));
  assert.deepEqual(read("engineer in pune"), F({ q: "engineer", city: "pune" }));
  assert.deepEqual(read("senior engineer"), F({ level: "senior", q: "engineer" }));
  assert.deepEqual(read("sales manager delhi"), F({ role: "sales-bd", city: "delhi" }));
  assert.deepEqual(read("manager"), F({ q: "manager" }));
  assert.deepEqual(read("system design"), F({ q: "system design" }));
  assert.deepEqual(read("accounts executive mumbai"), F({ role: "finance-accounting", city: "mumbai" }));
  assert.deepEqual(read("account executive mumbai"), F({ role: "sales-bd", city: "mumbai" }));
  assert.deepEqual(read("lead backend engineer"), F({ level: "lead", role: "backend" }));
  assert.deepEqual(read("frontend react developer"), F({ role: "frontend", skills: ["react"] }));
  assert.deepEqual(read("full stack developer (MERN) - 2+ years - Pune"), F({ role: "full-stack", years: "2", city: "pune" }));
  assert.deepEqual(read("kolkata/remote"), F({ city: "kolkata", remote: true }));
  assert.deepEqual(read("senior software engineer at google"), F({ level: "senior", role: "software", q: "google" }));
  assert.deepEqual(read('"react native" pune'), F({ q: '"react native"', city: "pune" }));
  assert.deepEqual(read('"3 years" of fun'), F({ q: '"3 years" fun' }));
  assert.deepEqual(read(""), F({}));
  assert.deepEqual(read("   ,, ;"), F({}));
});

test("each part knows where it was said, a city with its little words", () => {
  const text = "backend developer in Pune, 3 years, payments";
  const u = understand(text, V);
  const said = (f: string) => u.parts.filter((p) => p.field === f).map((p) => p.spans.map(([a, b]) => text.slice(a, b)));
  assert.deepEqual(said("role"), [["backend", "developer"]]);
  assert.deepEqual(said("city"), [["Pune", "in"]]);
  assert.deepEqual(said("years"), [["3 years"]]);
  assert.deepEqual(said("q"), [["payments"]]);
  assert.deepEqual(
    u.parts.map((p) => p.field),
    ["role", "city", "years", "q"],
  );
});

test("the same sentence always reads the same", () => {
  const t = "Remote senior backend payments in Bangalore, 3+ years, kafka";
  assert.deepEqual(understand(t, V), understand(t, V));
  assert.deepEqual(understand(t, vocabulary(OPTIONS)), understand(t, V));
});

const STATES: Fields[] = [
  F({}),
  F({ role: "backend", city: "pune", years: "3" }),
  F({ remote: true, role: "data-analytics" }),
  F({ type: "internship", city: "bengaluru" }),
  F({ type: "internship" }),
  F({ years: "0", city: "hyderabad" }),
  F({ years: "0" }),
  F({ city: "navi-mumbai" }),
  F({ q: "payments" }),
  F({ skills: ["react native"] }),
  F({ skills: ["go", "shell", "express"] }),
  F({ remote: true, level: "senior", role: "backend", q: "payments", city: "pune", years: "3", type: "contract", skills: ["kafka", "go"] }),
  F({ level: "entry", role: "frontend", years: "1" }),
  F({ level: "intern", type: "internship", years: "0" }),
  F({ level: "manager", role: "product-project", city: "gurugram" }),
  F({ role: "software", skills: ["java"] }),
  F({ type: "full-time", role: "qa-testing" }),
];

test("compose writes a sentence that reads back as the same search", () => {
  for (const s of STATES) assert.deepEqual(read(compose(s, V)), s, JSON.stringify(s));
  for (const r of OPTIONS.roles) assert.deepEqual(read(compose(F({ role: r.value }), V)), F({ role: r.value }), r.value);
  for (const c of OPTIONS.cities) assert.deepEqual(read(compose(F({ city: c.value, role: "sales-bd" }), V)), F({ city: c.value, role: "sales-bd" }), c.value);
  for (const s of SKILL_NAMES.filter((x) => x !== "machine learning")) assert.deepEqual(read(compose(F({ skills: [s] }), V)), F({ skills: [s] }), s);
  for (let y = 0; y <= 30; y++) assert.deepEqual(read(compose(F({ years: String(y) }), V)), F({ years: String(y) }), String(y));
  for (const l of LEVELS) assert.deepEqual(read(compose(F({ level: l }), V)), F({ level: l }), l);
  for (const t of EMPLOYMENT_TYPES) assert.deepEqual(read(compose(F({ type: t, city: "pune" }), V)), F({ type: t, city: "pune" }), t);
});

test("compose reads like a person wrote it", () => {
  assert.equal(compose(F({ role: "backend", city: "pune", years: "3" }), V), "backend in Pune, up to 3 years");
  assert.equal(compose(F({ city: "pune" }), V), "jobs in Pune");
  assert.equal(compose(F({ years: "0", city: "hyderabad" }), V), "freshers in Hyderabad");
  assert.equal(compose(F({ type: "internship", city: "bengaluru" }), V), "internships in Bengaluru");
  assert.equal(compose(F({ remote: true, role: "data-analytics", skills: ["sql", "go"] }), V), "remote data analytics, sql, golang");
  assert.equal(compose(F({}), V), "");
});

test("rewrite changes the part that changed and keeps the visitor's own words", () => {
  const base = F({ role: "backend", city: "pune" });
  const t = "backend developer in Pune";
  assert.equal(rewrite(t, base, { ...base, city: "mumbai" }, V), "backend developer in Mumbai");
  assert.equal(rewrite(t, base, { ...base, city: "" }, V), "backend developer");
  assert.equal(rewrite(t, base, { ...base, role: "frontend" }, V), "frontend developer in Pune");
  assert.equal(rewrite(t, base, { ...base, role: "" }, V), "Pune");
  assert.equal(rewrite(t, base, { ...base, years: "3" }, V), "backend developer in Pune, up to 3 years");
  assert.equal(rewrite(t, base, { ...base, remote: true }, V), "remote backend developer in Pune");
  assert.equal(rewrite(t, base, { ...base, skills: ["kafka"] }, V), "backend developer in Pune, kafka");
  assert.equal(rewrite("remote in Pune", F({ remote: true, city: "pune" }), F({ remote: true, city: "pune", role: "backend" }), V), "remote backend in Pune");
  assert.equal(rewrite("payments", F({ q: "payments" }), F({ q: "payments", role: "backend" }), V), "backend payments");
  assert.equal(rewrite("backend in Pune with 3 years", F({ role: "backend", city: "pune", years: "3" }), F({ role: "backend", city: "pune", years: "5" }), V), "backend in Pune, up to 5 years");
  assert.equal(rewrite("backend in Pune with 3 years", F({ role: "backend", city: "pune", years: "3" }), F({ role: "backend", city: "pune" }), V), "backend in Pune");
  assert.equal(rewrite("payments backend in Pune", F({ q: "payments", role: "backend", city: "pune" }), F({ role: "backend", city: "pune" }), V), "backend in Pune");
  assert.equal(rewrite("react and node", F({ skills: ["react", "node.js"] }), F({ skills: ["node.js"] }), V), "node");
  assert.equal(rewrite("jobs in Pune", F({ city: "pune" }), F({}), V), "");
  assert.equal(rewrite("", F({}), F({ role: "backend", city: "pune" }), V), "backend in Pune");
  // Typing in the skills box: "sq" was searched as words until it became "sql".
  assert.equal(rewrite("backend, java, sq", F({ role: "backend", skills: ["java", "sq"] }), F({ role: "backend", skills: ["java", "sql"] }), V), "backend, java, sql");
  assert.equal(rewrite("backend developer, java", F({ role: "backend", skills: ["java"] }), F({ role: "backend", skills: ["java", "sq"] }), V), "backend developer, java, sq");
  // A link's words that name a skill (q=java) read as the skill: taking the words out clears the sentence.
  assert.equal(rewrite("java", F({ q: "java" }), F({}), V), "");
});

test("after rewrite the sentence reads as the new search", () => {
  const patches: Partial<Fields>[] = [
    { role: "frontend" },
    { role: "" },
    { city: "mumbai" },
    { city: "" },
    { years: "7" },
    { years: "0" },
    { years: "" },
    { remote: true },
    { remote: false },
    { type: "contract" },
    { type: "" },
    { level: "lead" },
    { level: "" },
    { skills: ["kafka", "go"] },
    { skills: [] },
    { q: "" },
  ];
  for (const s of STATES) {
    const text = compose(s, V);
    for (const p of patches) {
      const next = { ...s, ...p };
      // Words are only ever taken away by a filter; and the words of a composed sentence stay put.
      if (p.q === undefined && s.q !== next.q) continue;
      // Skills may come back in another order: the search takes any of them.
      const got = read(rewrite(text, s, next, V));
      assert.deepEqual({ ...got, skills: got.skills.sort() }, { ...next, skills: [...next.skills].sort() }, `${text} + ${JSON.stringify(p)}`);
    }
  }
});

test("tidy takes out what a removed part leaves behind", () => {
  assert.equal(tidy("backend  in"), "backend");
  assert.equal(tidy(", , backend ,in Pune ,"), "backend,in Pune");
  assert.equal(tidy("and kafka"), "kafka");
  assert.equal(tidy("c++ and c#"), "c++ and c#");
  assert.equal(tidy(" - "), "");
});

test("chips name each part, and a chip's removal leaves the rest", () => {
  const s = F({ role: "backend", city: "pune", years: "3", q: "payments", skills: ["kafka", "go"], remote: true, level: "senior", type: "contract" });
  assert.deepEqual(
    chipsFor(s, V).map((c) => `${c.kind}: ${c.label}`),
    ["workplace: remote only", "level: Senior", "role: Backend", "city: Pune", "experience: up to 3 years", "employment: Contract", "skill: kafka", "skill: go", "words: payments"],
  );
  assert.equal(chipsFor(F({ years: "0" }), V)[0]!.label, "freshers (0 years)");
  assert.deepEqual(withoutChip(s, { field: "skills", value: "kafka" }).skills, ["go"]);
  assert.deepEqual(withoutChip(s, { field: "city", value: "pune" }), { ...s, city: "" });
  assert.deepEqual(withoutChip(s, { field: "remote", value: "1" }), { ...s, remote: false });
});

test("examples: the first five the index has jobs for", () => {
  assert.deepEqual(
    pickExamples(OPTIONS).map((e) => e.text),
    EXAMPLES.slice(0, 5),
  );
  const counted: FilterOptions = {
    ...OPTIONS,
    roles: OPTIONS.roles.map((r) => ({ ...r, count: r.value === "product-project" ? 0 : 10 })),
    cities: OPTIONS.cities.map((c) => ({ ...c, count: c.value === "hyderabad" ? 0 : 10 })),
  };
  const picked = pickExamples(counted).map((e) => e.text);
  assert.ok(!picked.includes("Freshers in Hyderabad"));
  assert.ok(!picked.includes("Product managers in Gurugram"));
  assert.equal(picked.length, 5);
  assert.deepEqual(pickExamples(counted)[0]!.fields, F({ role: "frontend", city: "bengaluru" }));
});

test("the form without JavaScript: an edited sentence decides, an unchanged one leaves the filters", () => {
  const p = (qs: string) => parseState(new URLSearchParams(qs), OPTIONS);
  // Edited: what the sentence says, whatever the filters still say.
  assert.deepEqual(p("ask=backend+in+pune%2C+kafka&said=&role=design&city=mumbai&view=gazette"), {
    ...F({ role: "backend", city: "pune", skills: ["kafka"] }),
    view: "gazette",
  });
  assert.deepEqual(p("ask=&said=backend+in+Pune&role=backend&city=pune"), { ...F({}), view: "board" });
  // Unchanged: the filters (and the words, kept in a hidden field) decide.
  assert.deepEqual(p("ask=backend+in+Pune&said=backend+in+Pune&role=frontend&city=pune&q=payments"), { ...F({ role: "frontend", city: "pune", q: "payments" }), view: "board" });
  // A chip's × without JavaScript.
  assert.deepEqual(p("role=backend&city=pune&drop=city"), { ...F({ role: "backend" }), view: "board" });
  assert.deepEqual(p("skills=java,kafka&drop=skills:java"), { ...F({ skills: ["kafka"] }), view: "board" });
  assert.deepEqual(p("ask=backend+in+pune&said=&drop=role"), { ...F({ city: "pune" }), view: "board" });
  // Without options, every city and role but no skills.
  assert.deepEqual(parseState({ ask: "react developer in bangalore", said: "" }), { ...F({ q: "react", role: "software", city: "bengaluru" }), view: "board" });
  // A link without the sentence reads as before.
  assert.deepEqual(p("q=payments&role=backend&city=Bangalore&years=3&remote=1&skills=Java,%20SQL"), {
    ...F({ q: "payments", role: "backend", city: "Bangalore", years: "3", remote: true, skills: ["java", "sql"] }),
    view: "board",
  });
});
