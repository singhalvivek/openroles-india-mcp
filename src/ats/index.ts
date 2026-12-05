import { ATS_IDS, type Adapter, type AtsId } from "../types.ts";
import { ashby } from "./ashby.ts";
import { greenhouse } from "./greenhouse.ts";
import { lever } from "./lever.ts";
import { personio } from "./personio.ts";
import { recruitee } from "./recruitee.ts";
import { smartrecruiters } from "./smartrecruiters.ts";
import { teamtailor } from "./teamtailor.ts";
import { workable } from "./workable.ts";
import { workday } from "./workday.ts";

export const ADAPTERS: Record<AtsId, Adapter> = {
  greenhouse,
  lever: lever("lever"),
  "lever-eu": lever("lever-eu"),
  ashby,
  smartrecruiters,
  workable,
  recruitee,
  workday,
  personio,
  teamtailor,
};

export interface JobRef {
  ats: AtsId;
  slug: string;
  jobId: string;
}

/** "greenhouse:databricks:7654321" → its parts. */
export function parseJobId(id: string): JobRef {
  const [ats, slug, ...rest] = id.split(":");
  const jobId = rest.join(":");
  if (!ats || !(ATS_IDS as readonly string[]).includes(ats) || !slug || !jobId) {
    throw new Error(`not a job id: "${id}" (expected <ats>:<board>:<job>, e.g. greenhouse:databricks:7654321)`);
  }
  return { ats: ats as AtsId, slug, jobId };
}

const URLS: [AtsId, RegExp][] = [
  ["greenhouse", /^https?:\/\/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([^/?#]+)\/jobs\/(\d+)/i],
  ["greenhouse", /^https?:\/\/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/embed\/job_app\?(?:.*&)?for=([^&#]+)&(?:.*&)?token=(\d+)/i],
  ["lever-eu", /^https?:\/\/jobs\.eu\.lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i],
  ["lever", /^https?:\/\/jobs\.lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i],
  ["ashby", /^https?:\/\/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i],
  ["smartrecruiters", /^https?:\/\/(?:jobs|careers)\.smartrecruiters\.com\/([^/?#]+)\/(\d+)/i],
  ["workable", /^https?:\/\/apply\.workable\.com\/([^/?#]+)\/j\/([0-9A-Z]+)/i],
  ["recruitee", /^https?:\/\/([a-z0-9-]+)\.recruitee\.com\/o\/([^/?#]+)/i],
  ["personio", /^https?:\/\/([a-z0-9-]+)\.jobs\.personio\.(?:de|com)\/job\/(\d+)/i],
  ["teamtailor", /^https?:\/\/([a-z0-9-]+)\.teamtailor\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?jobs\/(\d+)/i],
];
/** Workday: https://<tenant>.<wdN>.myworkdayjobs.com/[<locale>/]<site>/job/[<location>/]<posting id>, board "tenant/wdN/site". */
const WORKDAY = /^https?:\/\/([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[a-z]{2}\/)?([^/?#]+)\/job\/([^?#]+)/i;
/** The posting id in a Workday job path: its last part, past an /apply. */
const workdayPostingOf = (path: string) => {
  const parts = path.split("/").filter(Boolean);
  if (parts.at(-1)?.toLowerCase() === "apply") parts.pop();
  return parts.at(-1) ?? null;
};

/** A careers link from a supported ATS → the job it names, or null. */
export function jobFromUrl(url: string): JobRef | null {
  const wd = url.trim().match(WORKDAY);
  const posting = wd ? workdayPostingOf(wd[4]!) : null;
  if (wd && posting) return { ats: "workday", slug: `${wd[1]!.toLowerCase()}/${wd[2]!.toLowerCase()}/${decodeURIComponent(wd[3]!)}`, jobId: decodeURIComponent(posting) };
  for (const [ats, re] of URLS) {
    const m = url.trim().match(re);
    if (m?.[1] && m[2]) return { ats, slug: decodeURIComponent(m[1]), jobId: decodeURIComponent(m[2]) };
  }
  return null;
}
