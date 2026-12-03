/** Display names for the slugs in landing URLs: from the index when it answers, else from the slug. */
import { canonicalCity } from "../src/india.ts";
import { citySlug, roleLabel } from "../src/site.ts";
import { getCities, getCompanies, getRoles } from "./data.ts";
import { unslug } from "./format.ts";

export async function cityName(slug: string) {
  return (await getCities()).find((c) => c.slug === slug)?.city ?? unslug(slug);
}
export async function roleName(slug: string) {
  return (await getRoles()).find((r) => r.slug === slug)?.label ?? roleLabel(slug);
}
export async function companyName(slug: string) {
  return (await getCompanies()).find((c) => c.slug === slug)?.name ?? unslug(slug);
}

/** Path segments from the URL: only slug characters get through. */
export const cleanSlug = (s: string) => (/^[a-z0-9][a-z0-9-]{0,80}$/.test(s) ? s : null);

/**
 * The canonical slug for a city written another way ("Bangalore", "gurgaon", "Pune"), when it
 * differs from what was asked, so the page can redirect there. Null when there is nothing better.
 */
export async function betterCitySlug(given: string): Promise<string | null> {
  const lower = given.toLowerCase();
  const known = await getCities();
  if (known.some((c) => c.slug === lower)) return lower === given ? null : lower;
  const canon = canonicalCity(lower.replace(/-/g, " "));
  if (!canon) return lower !== given && cleanSlug(lower) ? lower : null;
  const slug = known.find((c) => c.city === canon)?.slug ?? citySlug(canon);
  return slug === given ? null : slug;
}
