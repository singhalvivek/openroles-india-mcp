import { getLanding } from "../../../../lib/data.ts";
import { fmtNum } from "../../../../lib/format.ts";
import { cityName, cleanSlug, roleName } from "../../../../lib/names.ts";
import { OG_SIZE, OG_TYPE, ogCard } from "../../../../lib/og.tsx";

export const alt = "Open jobs for this role and city, from employers' own careers pages, shown as a railway departure board.";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const revalidate = 7200;

export default async function Image({ params }: { params: Promise<{ city: string; role: string }> }) {
  const p = await params;
  const city = cleanSlug(p.city) ?? "";
  const role = cleanSlug(p.role) ?? "";
  const [cName, rName, { landing }] = await Promise.all([cityName(city), roleName(role), getLanding({ city, role })]);
  return ogCard({
    kicker: cName,
    title: `${rName} jobs`,
    foot: landing ? `${fmtNum(landing.total)} jobs in ${cName} in the last 30 days` : undefined,
  });
}
