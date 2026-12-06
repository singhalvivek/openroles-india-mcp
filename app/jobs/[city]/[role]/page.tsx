import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { LandingView } from "../../../../components/LandingView.tsx";
import { getCities, getLanding, getRoles } from "../../../../lib/data.ts";
import { pageMeta } from "../../../../lib/meta.ts";
import { betterCitySlug, cityName, cleanSlug, roleName } from "../../../../lib/names.ts";

export const revalidate = 7200;

type Params = Promise<{ city: string; role: string }>;

/** The busiest city and role pairs are built ahead; the rest on first visit. */
export async function generateStaticParams() {
  const [cities, roles] = await Promise.all([getCities(6), getRoles()]);
  const top = [...roles].sort((a, b) => b.open - a.open).slice(0, 6);
  return cities.flatMap((c) => top.map((r) => ({ city: c.slug, role: r.slug })));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const p = await params;
  const city = cleanSlug(p.city);
  const role = cleanSlug(p.role);
  if (!city || !role) return {};
  const [{ landing }, cName, rName] = await Promise.all([getLanding({ city, role }), cityName(city), roleName(role)]);
  return pageMeta({
    title: landing?.title ?? `${rName} jobs in ${cName}`,
    description: landing?.description || `${rName} jobs in ${cName}, read straight from employers' own careers pages and refreshed every 2 hours.`,
    path: landing?.path ?? `/jobs/${city}/${role}`,
    feed: { role, city: cName },
    // Thin city and role pages (site.ts: indexable false) stay out of search engines.
    index: landing?.indexable !== false,
  });
}

export default async function CityRolePage({ params }: { params: Params }) {
  const p = await params;
  const better = await betterCitySlug(p.city);
  if (better) permanentRedirect(`/jobs/${better}/${p.role.toLowerCase()}`);
  const city = cleanSlug(p.city);
  const role = cleanSlug(p.role.toLowerCase());
  if (!city || !role) notFound();
  if (role !== p.role) permanentRedirect(`/jobs/${city}/${role}`);
  const [{ landing, ok }, cName, rName] = await Promise.all([getLanding({ city, role }), cityName(city), roleName(role)]);
  if (ok && !landing) notFound();
  return (
    <LandingView
      kicker="City and role"
      landing={landing}
      fallbackTitle={`${rName} jobs in ${cName}`}
      crumbs={[
        { name: "Home", path: "/" },
        { name: cName, path: `/jobs/${city}` },
        { name: rName, path: `/jobs/${city}/${role}` },
      ]}
      search={{ city, role }}
    />
  );
}
