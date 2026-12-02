/** Contract stub (docs/PUBLIC-SITE.md): replaced by the site-data build. */
import type { JobSummary } from "./search.ts";
import type { Store } from "./store.ts";

export interface CityCount {
  city: string;
  slug: string;
  open: number;
}
export interface RoleCount {
  role: string;
  slug: string;
  label: string;
  open: number;
}
export interface CompanyCount {
  name: string;
  slug: string;
  ats: string;
  open: number;
}
export interface HomeStats {
  open: number;
  companies: number;
  cities: number;
  postedToday: number;
  lastRefresh: string | null;
}
export interface Landing {
  title: string;
  description: string;
  total: number;
  jobs: JobSummary[];
  related: { href: string; label: string }[];
}
const todo = (): never => {
  throw new Error("not built yet: see docs/PUBLIC-SITE.md");
};
export function homeStats(_store: Store): Promise<HomeStats> {
  return todo();
}
export function cities(_store: Store, _limit?: number): Promise<CityCount[]> {
  return todo();
}
export function roles(_store: Store): Promise<RoleCount[]> {
  return todo();
}
export function companies(_store: Store, _limit?: number): Promise<CompanyCount[]> {
  return todo();
}
/** City, role and company are slugs; none of them means the newest jobs overall. Null when nothing matches. */
export function landing(_store: Store, _p: { city?: string; role?: string; company?: string }): Promise<Landing | null> {
  return todo();
}
export function sitemapEntries(_store: Store): Promise<{ path: string; lastModified: string }[]> {
  return todo();
}
export function jobPostingJsonLd(_job: JobSummary): object {
  return todo();
}
export function llmsTxt(_stats: HomeStats): string {
  return todo();
}
