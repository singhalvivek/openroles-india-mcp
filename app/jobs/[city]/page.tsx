import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { LandingView } from "../../../components/LandingView.tsx";
import { getCities, getLanding } from "../../../lib/data.ts";
import { pageMeta } from "../../../lib/meta.ts";
import { betterCitySlug, cityName, cleanSlug } from "../../../lib/names.ts";

export const revalidate = 7200;

type Params = Promise<{ city: string }>;

/** The busiest cities are built ahead; the rest on first visit. */
export async function generateStaticParams() {
  return (await getCities(12)).map((c) => ({ city: c.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const slug = cleanSlug((await params).city);
  if (!slug) return {};
  const [{ landing }, name] = await Promise.all([getLanding({ city: slug }), cityName(slug)]);
  return pageMeta({
    title: landing?.title ?? `Jobs in ${name}`,
    description: landing?.description || `Open jobs in ${name}, read straight from employers' own careers pages and refreshed every 2 hours.`,
    path: landing?.path ?? `/jobs/${slug}`,
    feed: { city: name },
    // Thin city and role pages (site.ts: indexable false) stay out of search engines.
    index: landing?.indexable !== false,
  });
}

export default async function CityPage({ params }: { params: Params }) {
  const given = (await params).city;
  const better = await betterCitySlug(given);
  if (better) permanentRedirect(`/jobs/${better}`);
  const slug = cleanSlug(given);
  if (!slug) notFound();
  const [{ landing, ok }, name] = await Promise.all([getLanding({ city: slug }), cityName(slug)]);
  if (ok && !landing) notFound();
  return (
    <LandingView
      kicker="City"
      landing={landing}
      fallbackTitle={`Jobs in ${name}`}
      crumbs={[
        { name: "Home", path: "/" },
        { name, path: `/jobs/${slug}` },
      ]}
      search={{ city: slug }}
    />
  );
}
