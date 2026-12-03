import type { Metadata } from "next";
import { SITE_NAME } from "./env.ts";

/** A landing page too thin for search engines (site.ts marks it; the field is read with care). */
export const thin = (landing: object | null) => (landing as { indexable?: boolean } | null)?.indexable === false;

/** One page's metadata: title (the layout adds " · OpenRoles India"), description, canonical, cards. */
export function pageMeta(p: { title: string; description: string; path: string; index?: boolean; absoluteTitle?: boolean }): Metadata {
  return {
    title: p.absoluteTitle ? { absolute: p.title } : p.title,
    description: p.description,
    alternates: { canonical: p.path },
    openGraph: { title: p.title, description: p.description, url: p.path, siteName: SITE_NAME, type: "website", locale: "en_IN" },
    twitter: { card: "summary_large_image", title: p.title, description: p.description },
    ...(p.index === false ? { robots: { index: false, follow: true } } : {}),
  };
}
