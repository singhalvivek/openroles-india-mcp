import { ATS_IDS, type Adapter, type AtsId } from "../types.ts";
import { ashby } from "./ashby.ts";
import { eightfold } from "./eightfold.ts";
import { greenhouse } from "./greenhouse.ts";
import { keka } from "./keka.ts";
import { lever } from "./lever.ts";
import { oracle } from "./oracle.ts";
import { personio } from "./personio.ts";
import { recruitee } from "./recruitee.ts";
import { site } from "./site.ts";
import { smartrecruiters } from "./smartrecruiters.ts";
import { successfactors } from "./successfactors.ts";
import { teamtailor } from "./teamtailor.ts";
import { workable } from "./workable.ts";
import { zoho } from "./zoho.ts";

export const ADAPTERS: Record<AtsId, Adapter> = {
  greenhouse,
  lever: lever("lever"),
  "lever-eu": lever("lever-eu"),
  ashby,
  smartrecruiters,
  workable,
  recruitee,
  personio,
  teamtailor,
  keka,
  zoho,
  successfactors,
  oracle,
  eightfold,
  site,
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

/** A link pattern; its first two groups are the board and the job unless `pick` says otherwise. */
type UrlRule = [AtsId, RegExp, ((m: RegExpMatchArray) => [string, string] | null)?];

const URLS: UrlRule[] = [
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
  ["keka", /^https?:\/\/([a-z0-9-]+)\.keka\.com\/careers\/jobdetails\/(\d+)/i],
  // Zoho Recruit sites, on zohorecruit.* or an employer's own domain: the board is the host.
  ["zoho", /^https?:\/\/([a-z0-9.-]+)\/jobs\/Careers\/(\d{10,})(?:[/?#]|$)/i, (m) => [m[1]!.toLowerCase(), m[2]!]],
  ["oracle", /^https?:\/\/([a-z0-9.-]+\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[a-z_-]+\/sites\/([A-Za-z0-9_]+)\/(?:job|requisitions\/preview)\/(\d+)/i, (m) => [`${m[1]!.toLowerCase()}/${m[2]}`, m[3]!]],
  // Eightfold: the link must name the company domain its API is asked about (…?domain=qualcomm.com).
  [
    "eightfold",
    /^https?:\/\/([a-z0-9.-]+)\/careers\/job\/(\d+)\b.*[?&]domain=([a-z0-9.-]+)/i,
    (m) => [`${m[1]!.toLowerCase()}/${m[3]!.toLowerCase()}`, m[2]!],
  ],
  // SuccessFactors career sites: /job/<title>/<id>/ on the employer's host. Last, being the loosest.
  ["successfactors", /^https?:\/\/([a-z0-9.-]+)\/job\/[^/?#]+\/(\d{6,})\/?(?:[?#]|$)/i, (m) => [m[1]!.toLowerCase(), m[2]!]],
];

/** A careers link from a supported ATS → the job it names, or null. */
export function jobFromUrl(url: string): JobRef | null {
  for (const [ats, re, pick] of URLS) {
    const m = url.trim().match(re);
    if (!m?.[1] || !m[2]) continue;
    const [slug, jobId] = pick ? (pick(m) ?? []) : [m[1], m[2]];
    if (slug && jobId) return { ats, slug: decodeURIComponent(slug), jobId: decodeURIComponent(jobId) };
  }
  return null;
}
