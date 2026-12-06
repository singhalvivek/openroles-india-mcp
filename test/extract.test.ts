import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boardBoilerplate,
  commonBoilerplate,
  employmentType,
  experience,
  extract,
  foldKey,
  level,
  roles,
  sections,
  skills,
  splitText,
  workplace,
} from "../src/extract.ts";
import { job } from "./helpers.ts";

const none = () => false;
const noSections = { required: "", nice: "", other: "", headings: 0 };

test("boilerplate: paragraphs a board repeats, and those on three or more boards", () => {
  const about = "About Acme: we build payment systems for banks and merchants across Asia.";
  const notice = "We are an equal opportunity employer and value diversity at our company.";
  assert.deepEqual([...boardBoilerplate([`${about}\nJob one.`, `${about}\nJob two.`, "Short\nShort"])], [about], "short lines never count");
  const common = commonBoilerplate(new Map([["a", [notice]], ["b", [notice]], ["c", [`x\n${notice}`]], ["d", [about]]]));
  assert.deepEqual([...common], [notice]);
});

test("repeated paragraphs are boilerplate only outside the requirements", () => {
  const reqs = "Strong Java and Spring Boot skills, with 3+ years building backend services.";
  const isBoiler = (_: string, p: string) => p === reqs || p.startsWith("About");
  const text = `About Acme, a company that repeats this paragraph in every one of its postings.\nRequirements:\n${reqs}`;
  const sec = sections("b", text, isBoiler);
  assert.equal(sec.required, reqs);
  assert.equal(sec.other, "");
  assert.deepEqual(splitText("b", text, isBoiler), {
    text: `Requirements:\n${reqs}`,
    company_text: "About Acme, a company that repeats this paragraph in every one of its postings.",
  });
});

test("experience: requirements first; company history never counts", () => {
  const sec = { ...noSections, required: "5–9 years in DevOps" };
  assert.deepEqual(experience("Engineer", sec, ""), { min: 5, max: 9, source: "requirements, phrasing" });
  assert.equal(experience("Engineer", noSections, "Over 25 years of experience serving clients worldwide."), null);
  assert.equal(experience("Engineer", noSections, "A 125-year heritage of engineering."), null);
  assert.deepEqual(experience("Analyst (3-5 years)", noSections, ""), { min: 3, max: 5, source: "title" });
});

test("level: title words, then stated years, then the board; SmartRecruiters' Executive is ignored", () => {
  assert.equal(level("Senior Software Engineer", null, null).value, "senior");
  assert.equal(level("Associate Director, Sales", null, null).value, "manager");
  assert.equal(level("Associate Engineer", null, null).value, "entry");
  assert.equal(level("Software Engineer", { min: 6, max: null, source: "text" }, null).value, "senior");
  assert.equal(level("Operations Executive", null, "Executive").value, null);
  assert.deepEqual(level("Chef de Partie", null, "Entry level"), { value: "entry", source: "board" });
});

test("roles: tags from the title, near roles apart, non-software engineering kept out", () => {
  assert.deepEqual(roles("Java/Angular Developer", null, []).roles, ["frontend", "full-stack"]);
  assert.deepEqual(roles("Full Stack Engineer", null, []).related, ["backend", "frontend"]);
  assert.deepEqual(roles("QA/QC Engineer - Piping", null, []).roles, ["engineering-non-software"]);
  assert.deepEqual(roles("Forward Deployed Engineer", null, []).roles, ["solutions-engineering"]);
  assert.ok(!roles("Model Evaluation Specialist", null, []).roles.includes("finance-accounting"), '"valuation" inside "Evaluation" is not finance');
  assert.deepEqual(roles("Lead Engineer", null, ["java", "kafka"]).roles, ["software-general"], "skills settle a bare engineer title");
  assert.deepEqual(roles("Associate", "Customer Service", []).roles, ["customer-support"], "the department, when the title says nothing");
});

test("skills: required, nice to have or mentioned; never Java for JavaScript", () => {
  const sec = { ...noSections, required: "Node.js, PostgreSQL and AWS", nice: "Kubernetes" };
  const s = skills("Backend Engineer", sec, "We use Kafka.");
  assert.deepEqual(s.required, ["javascript", "node.js", "postgresql", "aws"], "in the skills list's order; Node.js names JavaScript too");
  assert.deepEqual(s.nice, ["kubernetes"]);
  assert.deepEqual(s.mentioned, ["kafka"]);
  assert.deepEqual(skills("JavaScript Developer", noSections, "").all, ["javascript"]);
  assert.deepEqual(skills("Engineer", noSections, "You excel at teamwork. Go to market fast.").all, [], "ambiguous words only in safe forms");
});

test("workplace and employment type", () => {
  assert.equal(workplace("In-Office", "Remote - India", "Engineer").value, "onsite", "the board's own field first");
  assert.deepEqual(workplace(null, "Bengaluru", "Engineer (Remote)"), { value: "remote", source: "text" });
  assert.equal(employmentType("Internship", "Regional Director", { min: 8, max: null, source: "text" }), null, "a board labelling senior jobs internships");
  assert.equal(employmentType("Internship", "Software Engineer", null), "internship");
  assert.equal(employmentType("Full-time", "Data Intern", null), "internship", "the title wins");
  assert.equal(employmentType("Contract", "Engineer", null), "contract");
});

test("fold key: the same opening apart from codes, brackets and places", () => {
  assert.equal(foldKey("Acme", "Sr. Backend Engineer (R123456) - Pune"), foldKey("Acme", "Senior Backend Engineer - Bengaluru"));
  assert.notEqual(foldKey("Acme", "Backend Engineer"), foldKey("Beta", "Backend Engineer"));
});

test("fold key: underscored places and codes fold; the same title for different jobs does not", () => {
  // Kotak posts one vacancy per branch, the branch or position codes after underscores.
  assert.equal(foldKey("Kotak", "Personal Banker-Inbound_Mumbai"), foldKey("Kotak", "Personal Banker-Inbound_Pune"));
  assert.equal(foldKey("Kotak", "Sky VRM_Sky Channel_0206_1461_1089222"), foldKey("Kotak", "Sky VRM_Sky Channel_0311_1461_1089555"));
  // Wipro reuses a title for jobs that differ in their skills: those stay apart; the same skills in any order fold.
  assert.notEqual(foldKey("Wipro", "Developer L4", ["java"]), foldKey("Wipro", "Developer L4", ["sap abap"]));
  assert.equal(foldKey("Wipro", "Developer L4", ["java", "spring boot"]), foldKey("Wipro", "Developer L4 - Pune", ["spring boot", "java", "java"]));
});

test("extract: Bosch's underscored titles read as words", () => {
  const x = extract(job({ id: "smartrecruiters:boschgroup:1", title: "BGSW_2026_SAP_CONTROLLING_SME", description: "Run SAP CO." }), none);
  assert.deepEqual(x.roles, ["enterprise-apps"]);
  assert.ok(x.skills_required.includes("sap"));
});
