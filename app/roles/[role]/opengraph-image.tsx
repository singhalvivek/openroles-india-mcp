import { getLanding } from "../../../lib/data.ts";
import { fmtNum } from "../../../lib/format.ts";
import { cleanSlug, roleName } from "../../../lib/names.ts";
import { OG_SIZE, OG_TYPE, ogCard } from "../../../lib/og.tsx";

export const alt = "Open jobs for this role across India, from employers' own careers pages, shown as a railway departure board.";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const revalidate = 7200;

export default async function Image({ params }: { params: Promise<{ role: string }> }) {
  const role = cleanSlug((await params).role) ?? "";
  const [name, { landing }] = await Promise.all([roleName(role), getLanding({ role })]);
  return ogCard({
    kicker: "Across India",
    title: `${name} jobs`,
    foot: landing ? `${fmtNum(landing.total)} jobs in the last 30 days, from the employers’ own pages` : undefined,
  });
}
