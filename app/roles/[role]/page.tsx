import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { LandingView } from "../../../components/LandingView.tsx";
import { getLanding, getRoles } from "../../../lib/data.ts";
import { pageMeta } from "../../../lib/meta.ts";
import { cleanSlug, roleName } from "../../../lib/names.ts";

export const revalidate = 7200;

type Params = Promise<{ role: string }>;

export async function generateStaticParams() {
  const roles = await getRoles();
  return [...roles]
    .sort((a, b) => b.open - a.open)
    .slice(0, 12)
    .map((r) => ({ role: r.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const role = cleanSlug((await params).role);
  if (!role) return {};
  const [{ landing }, name] = await Promise.all([getLanding({ role }), roleName(role)]);
  return pageMeta({
    title: landing?.title ?? `${name} jobs in India`,
    description: landing?.description || `${name} jobs across India, read straight from employers' own careers pages and refreshed every 2 hours.`,
    path: landing?.path ?? `/roles/${role}`,
    feed: { role },
    // Thin city and role pages (site.ts: indexable false) stay out of search engines.
    index: landing?.indexable !== false,
  });
}

export default async function RolePage({ params }: { params: Params }) {
  const given = (await params).role;
  const role = cleanSlug(given.toLowerCase());
  if (!role) notFound();
  if (role !== given) permanentRedirect(`/roles/${role}`);
  const [{ landing, ok }, name] = await Promise.all([getLanding({ role }), roleName(role)]);
  if (ok && !landing) notFound();
  return (
    <LandingView
      kicker="Role"
      landing={landing}
      fallbackTitle={`${name} jobs in India`}
      crumbs={[
        { name: "Home", path: "/" },
        { name, path: `/roles/${role}` },
      ]}
      search={{ role }}
    />
  );
}
