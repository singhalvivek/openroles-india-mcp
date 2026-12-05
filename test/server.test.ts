import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { refresh } from "../src/refresh.ts";
import { buildServer } from "../src/server.ts";
import { Store } from "../src/store.ts";
import { FakeHttp } from "./helpers.ts";
import * as F from "./fixtures.ts";

async function connect(store: Store, http: FakeHttp) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer({ store, http }).connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    const text = r.content[0]!.text;
    return r.isError ? { error: text } : JSON.parse(text);
  };
  return { client, call };
}

test("the MCP tools end to end", async () => {
  const store = await Store.open(":memory:", { now: () => new Date("2026-11-23T00:00:00Z") });
  const routes: Record<string, unknown> = {
    [`${F.GH}/acme/jobs?content=true`]: F.greenhouseBoard,
    [`${F.GH}/acme/jobs/101?questions=true`]: F.greenhouseQuestions,
    [`${F.LEVER}/acme?mode=json`]: F.leverBoard,
    [`https://jobs.lever.co/acme/${F.LEVER_ID}/apply`]: F.leverApplyHtml,
    [`${F.WORKABLE}/acme?details=true`]: F.workableAccount,
  };
  const http = new FakeHttp(routes);
  const { client, call } = await connect(store, http);

  assert.match((await call("search_jobs")).error, /index is empty/);
  await refresh(store, [
    { ats: "greenhouse", slug: "acme", name: "Acme" },
    { ats: "lever", slug: "acme", name: "Acme" },
    { ats: "workable", slug: "acme", name: "Acme Labs" },
  ], http);

  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(tools, ["find_company", "get_application_form", "get_job", "index_status", "list_companies", "new_jobs_since", "search_jobs"]);

  const all = await call("search_jobs", {});
  assert.equal(all.total, 3);
  assert.deepEqual((await call("search_jobs", { city: "Hyderabad" })).jobs.map((j: { id: string }) => j.id), [`lever:acme:${F.LEVER_ID}`]);
  const two = (await call("search_jobs", { city: ["Hyderabad", "Bangalore"] })).jobs.map((j: { id: string }) => j.id);
  assert.ok(two.includes(`lever:acme:${F.LEVER_ID}`) && two.includes("greenhouse:acme:101"), "several cities in one call");
  assert.deepEqual((await call("new_jobs_since", { since: "2000-01-01", city: ["Hyderabad"] })).new.jobs.map((j: { id: string }) => j.id), [`lever:acme:${F.LEVER_ID}`]);
  assert.equal((await call("search_jobs", { query: "payments" })).jobs[0].id, "greenhouse:acme:101");

  const byUrl = await call("get_job", { url: "https://job-boards.greenhouse.io/acme/jobs/101" });
  assert.equal(byUrl.source, "index");
  assert.equal(byUrl.job.title, "Software Engineer - Backend");
  assert.match(byUrl.job.text, /Build payments/);
  assert.equal(byUrl.job.company_text, "");
  assert.deepEqual(byUrl.job.roles, ["backend"]);
  assert.equal(byUrl.job.experience, "2–5 years");

  const backend = await call("search_jobs", { role: "software", max_experience_years: 3 });
  assert.deepEqual(
    backend.jobs.map((j: { title: string; match: string }) => `${j.title.trim()}: ${j.match}`),
    ["SDE 2: strong", "Software Engineer - Backend: strong", "Full Stack Developer: partial"],
    "equally strong: the newer first",
  );
  assert.deepEqual(backend.jobs[2].why, ["role: full-stack", "experience 4–6 years"], "one year over the limit is partial");
  // Oversized input is refused before it reaches the database.
  assert.match((await call("search_jobs", { query: "x".repeat(201) })).error, /200/);
  assert.match((await call("search_jobs", { skills: Array.from({ length: 16 }, (_, i) => `s${i}`) })).error, /15/);
  assert.match((await call("search_jobs", { role: "baker" })).error, /Invalid/);

  const form = await call("get_application_form", { id: `lever:acme:${F.LEVER_ID}` });
  assert.equal(form.supported, true);
  assert.equal(form.required, 4);
  assert.deepEqual(form.flags.map((f: { kind: string }) => f.kind), ["compensation", "notice_period"]);
  assert.equal((await call("get_application_form", { id: "workable:acme:AB12CD34EF" })).supported, false);

  // The Greenhouse job closes on the employer's side: a live check says so and closes it in the index.
  routes[`${F.GH}/acme/jobs/101`] = [404, "gone"];
  const gone = await call("get_job", { id: "greenhouse:acme:101", check_live: true });
  assert.equal(gone.open, false);
  assert.equal((await call("search_jobs", {})).total, 2);
  assert.equal((await call("new_jobs_since", { since: "2000-01-01" })).closed.count, 1);
  assert.match((await call("new_jobs_since", { since: "soon" })).error, /not a date/);

  const companies = await call("list_companies", {});
  assert.deepEqual(companies.companies.map((c: { name: string }) => c.name).sort(), ["Acme", "Acme Labs"]);
  const found = await call("find_company", { name: "Acme Labs" });
  assert.equal(found.in_index, true);
  assert.equal(found.boards[0].careers_url, "https://apply.workable.com/acme/");

  const status = await call("index_status");
  assert.equal(status.open_jobs, 2);
  assert.ok(status.last_refresh);
  assert.match((await call("get_job", { url: "https://www.naukri.com/job-listings-1" })).error, /not a careers link/);
  await store.close();
});
