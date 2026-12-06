import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { databaseFor, loadEnvFile, ROOT, underTest } from "../src/config.ts";
import { serveHttp } from "../src/http-server.ts";
import { politenessKey } from "../src/http.ts";
import { Store } from "../src/store.ts";
import { FakeHttp, job } from "./helpers.ts";

test("hosted mode needs DATABASE_URL; tests and local runs fall back to PGlite", () => {
  const url = "postgres://u@db.example:5432/jobs";
  assert.equal(databaseFor({ hosted: true, env: { DATABASE_URL: url } }), url);
  assert.throws(() => databaseFor({ hosted: true, env: {} }), /needs DATABASE_URL/);
  assert.throws(() => databaseFor({ hosted: true, env: { DATABASE_URL: "data/pgdata" } }), /postgres:\/\//);
  assert.throws(() => databaseFor({ hosted: true, db: "data/x", env: { DATABASE_URL: url } }), /DATABASE_URL only/);
  assert.equal(databaseFor({ hosted: false, env: { PGLITE_DIR: "/tmp/pg" } }), "/tmp/pg");
  assert.equal(databaseFor({ hosted: false, db: "/tmp/other", env: { DATABASE_URL: url } }), "/tmp/other");

  // The real entry point: started hosted without DATABASE_URL, it exits before opening anything.
  // An empty DATABASE_URL also keeps a .env from filling one in: this must never reach a real database.
  assert.ok(underTest, "under the test runner, .env is never read");
  const env = { ...process.env, DATABASE_URL: "" };
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--import", "tsx", "src/main.ts", "--http", "--port", "0"], { cwd: ROOT, env, encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not started: the hosted mode \(--http\) needs DATABASE_URL/);
});

test(".env settings fill in what the environment does not set", () => {
  const dir = mkdtempSync(join(tmpdir(), "env-"));
  const path = join(dir, ".env");
  writeFileSync(path, "# a comment\nDATABASE_URL=postgresql://u:p%40ss@db.example:5432/jobs\nPORT=9000\n");
  const env: Record<string, string | undefined> = { PORT: "8080" };
  loadEnvFile(path, env);
  assert.equal(env.DATABASE_URL, "postgresql://u:p%40ss@db.example:5432/jobs");
  assert.equal(env.PORT, "8080", "the environment wins");
  loadEnvFile(join(dir, "missing"), env);
  rmSync(dir, { recursive: true });
});

test("hosted mode: /health, the API key, and tools over Streamable HTTP", async () => {
  const store = await Store.open(":memory:", { now: () => new Date("2026-11-23T00:00:00Z") });
  await store.syncBoard({ ats: "greenhouse", slug: "acme", name: "Acme" }, [job({ id: "greenhouse:acme:1" })], 1);
  const server = serveHttp({ store, http: new FakeHttp() }, { port: 0, host: "127.0.0.1", apiKey: "k-test" });
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const health = (await (await fetch(`${base}/health`)).json()) as { open_jobs: number };
    assert.equal(health.open_jobs, 1);
    assert.equal((await fetch(`${base}/mcp`, { method: "POST", body: "{}" })).status, 401);
    assert.equal((await fetch(`${base}/elsewhere`)).status, 404);

    const client = new Client({ name: "test", version: "0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: "Bearer k-test" } } }));
    assert.equal((await client.listTools()).tools.length, 7);
    const r = (await client.callTool({ name: "search_jobs", arguments: { city: "Bangalore" } })) as { content: { text: string }[] };
    assert.equal(JSON.parse(r.content[0]!.text).total, 1);
    await client.close();
  } finally {
    server.close();
    await store.close();
  }
});

test("boards on a system that gives each employer a subdomain count as one host for the rate limits", () => {
  assert.equal(politenessKey("acme.jobs.personio.de"), "jobs.personio.de");
  assert.equal(politenessKey("Beta.Jobs.Personio.com"), "jobs.personio.com");
  assert.equal(politenessKey("acme.teamtailor.com"), "teamtailor.com");
  assert.equal(politenessKey("acme.recruitee.com"), "recruitee.com");
  assert.equal(politenessKey("jupiter.keka.com"), "keka.com");
  assert.equal(politenessKey("igssl.zohorecruit.in"), "zohorecruit.in");
  assert.equal(politenessKey("acme.zohorecruit.com.au"), "zohorecruit.com.au");
  assert.equal(politenessKey("qualcomm.eightfold.ai"), "eightfold.ai");
  assert.equal(politenessKey("eeho.fa.us2.oraclecloud.com"), "eeho.fa.us2.oraclecloud.com", "Oracle hosts are each employer's own");
  assert.equal(politenessKey("boards-api.greenhouse.io"), "boards-api.greenhouse.io", "others by their own host");
  assert.equal(politenessKey("notteamtailor.com"), "notteamtailor.com");
});
