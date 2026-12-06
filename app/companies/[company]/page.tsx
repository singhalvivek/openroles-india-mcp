import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { LandingView } from "../../../components/LandingView.tsx";
import { getCompanies, getLanding } from "../../../lib/data.ts";
import { pageMeta } from "../../../lib/meta.ts";
import { cleanSlug, companyName } from "../../../lib/names.ts";

export const revalidate = 7200;

type Params = Promise<{ company: string }>;

/** The employers with the most open jobs are built ahead; the rest on first visit. */
export async function generateStaticParams() {
  return (await getCompanies(24)).map((c) => ({ company: c.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const company = cleanSlug((await params).company);
  if (!company) return {};
  const [{ landing }, name] = await Promise.all([getLanding({ company }), companyName(company)]);
  return pageMeta({
    title: landing?.title ?? `Jobs at ${name} in India`,
    description: landing?.description || `${name}'s open jobs in India, read straight from its own careers page and refreshed every 2 hours.`,
    path: landing?.path ?? `/companies/${company}`,
    feed: { company: name },
    // Thin city and role pages (site.ts: indexable false) stay out of search engines.
    index: landing?.indexable !== false,
  });
}

export default async function CompanyPage({ params }: { params: Params }) {
  const given = (await params).company;
  const company = cleanSlug(given.toLowerCase());
  if (!company) notFound();
  if (company !== given) permanentRedirect(`/companies/${company}`);
  const [{ landing, ok }, name] = await Promise.all([getLanding({ company }), companyName(company)]);
  if (ok && !landing) notFound();
  return (
    <LandingView
      kicker="Employer"
      landing={landing}
      fallbackTitle={`Jobs at ${name} in India`}
      crumbs={[
        { name: "Home", path: "/" },
        { name, path: `/companies/${company}` },
      ]}
      linkCompanies={false}
    />
  );
}
