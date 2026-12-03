import { getLanding } from "../../../lib/data.ts";
import { fmtNum } from "../../../lib/format.ts";
import { cityName, cleanSlug } from "../../../lib/names.ts";
import { OG_SIZE, OG_TYPE, ogCard } from "../../../lib/og.tsx";

export const alt = "Open jobs in this city, from employers' own careers pages, shown as a railway departure board.";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const revalidate = 7200;

export default async function Image({ params }: { params: Promise<{ city: string }> }) {
  const slug = cleanSlug((await params).city) ?? "";
  const [name, { landing }] = await Promise.all([cityName(slug), getLanding({ city: slug })]);
  return ogCard({
    kicker: "City",
    title: `Jobs in ${name}`,
    foot: landing ? `${fmtNum(landing.total)} jobs in the last 30 days, from the employers’ own pages` : undefined,
  });
}
