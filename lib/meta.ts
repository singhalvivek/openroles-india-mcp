import type { Metadata } from "next";
import { feedUrl } from "../src/feed.ts";
import type { SearchFilter } from "../src/search.ts";
import { SITE_NAME, SITE_URL } from "./env.ts";

/**
 * One page's metadata: title (the layout adds " · OpenRoles India"), description, canonical,
 * cards, and with feed the page's jobs as an RSS feed browsers and feed readers find by themselves.
 */
export function pageMeta(p: { title: string; description: string; path: string; index?: boolean; absoluteTitle?: boolean; feed?: SearchFilter }): Metadata {
  return {
    title: p.absoluteTitle ? { absolute: p.title } : p.title,
    description: p.description,
    alternates: { canonical: p.path, ...(p.feed ? { types: { "application/rss+xml": [{ url: feedUrl(SITE_URL, p.feed), title: `${p.title} (RSS)` }] } } : {}) },
    openGraph: { title: p.title, description: p.description, url: p.path, siteName: SITE_NAME, type: "website", locale: "en_IN" },
    twitter: { card: "summary_large_image", title: p.title, description: p.description },
    ...(p.index === false ? { robots: { index: false, follow: true } } : {}),
  };
}
