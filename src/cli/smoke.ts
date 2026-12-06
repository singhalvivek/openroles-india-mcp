/**
 * Live check against the real APIs: one known board per ATS is listed, one of its jobs read, and
 * its form read where the ATS publishes one. Run before a release; the unit tests use recordings.
 *   npm run smoke
 */
import { ADAPTERS } from "../ats/index.ts";
import { USER_AGENT } from "../config.ts";
import { FetchHttp } from "../http.ts";
import type { AtsId } from "../types.ts";

const BOARDS: [AtsId, string][] = [
  ["greenhouse", "groww"],
  ["lever", "cred"],
  ["ashby", "sarvam"],
  ["smartrecruiters", "freshworks"],
  ["workable", "tiger-analytics"],
  // No Recruitee board with India jobs is known yet: this one checks the API's shape only.
  ["recruitee", "bunq"],
  // Personio's and Teamtailor's own boards: few India jobs on either system, so these check the feeds' shape.
  ["personio", "personio"],
  ["teamtailor", "career"],
  ["keka", "hr"],
  ["zoho", "careers.zohocorp.com"],
  // A small feed (under 1 MB); Wipro's is 49 MB.
  ["successfactors", "careers.tatamotors.com"],
  ["oracle", "eeho.fa.us2.oraclecloud.com/CX_45001"],
  ["eightfold", "qualcomm.eightfold.ai/qualcomm.com"],
];

const http = new FetchHttp({ userAgent: USER_AGENT });
let failed = 0;
for (const [ats, slug] of BOARDS) {
  const a = ADAPTERS[ats];
  try {
    const l = await a.list(slug, http);
    if (!l) throw new Error("board not found");
    let line = `${ats}/${slug}: ${l.total} jobs, ${l.jobs.length} in India`;
    const j = l.jobs[0];
    if (j) {
      const jobId = j.id.split(":").slice(2).join(":");
      const got = await a.get(slug, jobId, http);
      line += `; get ${got ? `ok (${got.description.length} chars)` : "MISSING"}`;
      if (!got) failed++;
      if (a.form) {
        const q = await a.form(slug, jobId, http);
        line += `; form ${q ? `${q.length} questions` : "MISSING"}`;
        if (!q?.length) failed++;
      }
    }
    console.log(line);
  } catch (e) {
    failed++;
    console.log(`${ats}/${slug}: FAILED ${(e as Error).message}`);
  }
}
process.exitCode = failed ? 1 : 0;
