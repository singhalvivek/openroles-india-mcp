/** Where the site lives: canonical URLs, sitemaps, JSON-LD and the MCP address all start here. */
export const SITE_URL = (process.env.SITE_URL || "https://openroles-india.vercel.app").replace(/\/+$/, "");
export const MCP_URL = `${SITE_URL}/mcp`;
export const SITE_NAME = "OpenRoles India";
/** Pages and cached reads are rebuilt at most this often, in step with the refresh every 2 hours. */
export const REVALIDATE_SECONDS = 7200;
/** The public limits (settings table defaults, docs/PUBLIC-SITE.md); shown on /connect and /how-it-works. */
export const LIMITS = { perMinute: 10, perDay: 400 };
export const SOURCES = ["Greenhouse", "Lever", "Ashby", "SmartRecruiters", "Workable", "Recruitee"];
export const abs = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
