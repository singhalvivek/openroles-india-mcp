import { getHomeStats } from "../lib/data.ts";
import { fmtNum } from "../lib/format.ts";
import { OG_SIZE, OG_TYPE, ogCard } from "../lib/og.tsx";

export const alt = "OpenRoles India: jobs in India straight from employers' own careers pages, on flap tiles like a railway departure board.";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const revalidate = 7200;

export default async function Image() {
  const stats = await getHomeStats();
  return ogCard({
    kicker: "Refreshed every 2 hours",
    title: "Jobs in India",
    foot:
      stats && stats.open > 0
        ? `${fmtNum(stats.open)} jobs in the last 30 days from ${fmtNum(stats.companies)} employers’ own careers pages`
        : "Straight from employers’ own careers pages. No reposts.",
  });
}
