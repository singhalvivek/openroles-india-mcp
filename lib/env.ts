/**
 * Site-wide constants, taken from src/site.ts where it has them. Server only: site.ts reaches the
 * Store, so client components receive what they need as props instead of importing this.
 */
import { DEFAULT_TOOL_LIMITS, LISTED_DAYS, SITE_NAME, siteUrl } from "../src/site.ts";

export { LISTED_DAYS, SITE_NAME };
/** Where the site lives (SITE_URL, else the Vercel default): canonical URLs, sitemap, JSON-LD and the MCP address start here. */
export const SITE_URL = siteUrl();
export const MCP_URL = `${SITE_URL}/mcp`;
/** Pages and cached reads are rebuilt at most this often, in step with the refresh every 2 hours. */
export const REVALIDATE_SECONDS = 7200;
/** The public limits (the settings table's defaults); shown on /connect and /how-it-works. */
export const LIMITS = DEFAULT_TOOL_LIMITS;
/** The systems read. Employers' own career sites (`npm run sites`) join this list once data/sites.json has a site whose jobs are in the index. */
export const SOURCES = ["Greenhouse", "Lever", "Ashby", "SmartRecruiters", "Workable", "Recruitee", "Personio", "Teamtailor", "Keka", "Zoho Recruit", "SuccessFactors", "Oracle Recruiting Cloud", "Eightfold"];
export const abs = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
