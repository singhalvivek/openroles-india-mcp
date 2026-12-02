import type { MetadataRoute } from "next";
import { getHomeStats, getSitemapEntries } from "../lib/data.ts";
import { abs } from "../lib/env.ts";

export const revalidate = 7200;

const FIXED = ["/", "/connect", "/how-it-works", "/status"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [entries, stats] = await Promise.all([getSitemapEntries(), getHomeStats()]);
  const fresh = stats?.lastRefresh ?? undefined;
  const seen = new Set<string>();
  const out: MetadataRoute.Sitemap = [];
  for (const e of [...FIXED.map((path) => ({ path, lastModified: path === "/" || path === "/status" ? fresh : undefined })), ...entries]) {
    if (seen.has(e.path)) continue;
    seen.add(e.path);
    out.push({ url: abs(e.path), ...(e.lastModified ? { lastModified: e.lastModified } : {}) });
  }
  return out;
}
