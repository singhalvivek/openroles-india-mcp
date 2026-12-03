import { getLanding } from "../../../lib/data.ts";
import { fmtNum } from "../../../lib/format.ts";
import { cleanSlug, companyName } from "../../../lib/names.ts";
import { OG_SIZE, OG_TYPE, ogCard } from "../../../lib/og.tsx";

export const alt = "This employer's open jobs in India, from its own careers page, shown as a railway departure board.";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const revalidate = 7200;

export default async function Image({ params }: { params: Promise<{ company: string }> }) {
  const company = cleanSlug((await params).company) ?? "";
  const [name, { landing }] = await Promise.all([companyName(company), getLanding({ company })]);
  return ogCard({
    kicker: "Employer",
    title: name,
    foot: landing ? `${fmtNum(landing.total)} jobs in India in the last 30 days, from its own careers page` : undefined,
  });
}
