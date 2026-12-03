import Link from "next/link";
import { LISTED_DAYS } from "../lib/env.ts";
import { breadcrumbLd } from "../lib/jsonld.ts";
import { fmtNum, plural } from "../lib/format.ts";
import { EMPTY_STATE, pageHref, VIEWS } from "../lib/search-state.ts";
import type { Landing } from "../src/site.ts";
import { Breadcrumbs } from "./Breadcrumbs.tsx";
import { JobLedger } from "./JobLedger.tsx";
import { JobPostings } from "./JobPostings.tsx";
import { JsonLd } from "./JsonLd.tsx";
import styles from "./LandingView.module.css";

const VIEW_NAMES = { board: "departure board", gazette: "gazette", map: "map" } as const;

/**
 * A landing page (/jobs/[city], /jobs/[city]/[role], /roles/[role], /companies/[company]): the
 * count, the newest jobs, related pages. When the index cannot be read it says so plainly.
 */
export function LandingView({
  kicker,
  landing,
  fallbackTitle,
  crumbs,
  search,
  linkCompanies = true,
}: {
  kicker: string;
  landing: Landing | null;
  fallbackTitle: string;
  crumbs: { name: string; path: string }[];
  /** The same jobs in the home page's search, when the search can express them. */
  search?: { city?: string; role?: string };
  /** Link each employer's name to its page here (not on an employer's own page). */
  linkCompanies?: boolean;
}) {
  const searchState = search ? { ...EMPTY_STATE, city: search.city ?? "", role: search.role ?? "" } : null;
  // site.ts names each listed employer's page; read with care, as the field is not in every version of the contract.
  const companySlugs = linkCompanies ? ((landing as { companySlugs?: Record<string, string> } | null)?.companySlugs ?? {}) : {};
  return (
    <div className="wrap">
      <JsonLd data={breadcrumbLd(crumbs)} />
      <Breadcrumbs items={crumbs} />
      <header className={styles.head}>
        <p className="label">{kicker}</p>
        <h1 className={styles.title}>{landing?.title ?? fallbackTitle}</h1>
        {landing ? (
          <>
            {landing.description ? <p className={styles.desc}>{landing.description}</p> : null}
            <p className={styles.count}>
              <strong>{plural(landing.total, "open job")}</strong> posted in the last {LISTED_DAYS} days
              {landing.jobs.length ? <> &middot; the newest {fmtNum(landing.jobs.length)} below</> : null} &middot; read from the employers&rsquo; own careers
              pages, refreshed every 2 hours
            </p>
          </>
        ) : (
          <p className={styles.desc}>
            The job index could not be read just now, so there is nothing to list. This page is rebuilt every 2 hours; try again shortly, or use the{" "}
            <Link href="/">search</Link>.
          </p>
        )}
        {searchState ? (
          <p className={styles.views}>
            Search and filter these as a{" "}
            {VIEWS.map((v, i) => (
              <span key={v}>
                <Link href={pageHref({ ...searchState, view: v })}>{VIEW_NAMES[v]}</Link>
                {i < VIEWS.length - 2 ? ", " : i === VIEWS.length - 2 ? " or " : ""}
              </span>
            ))}
            .
          </p>
        ) : null}
      </header>

      {landing && landing.jobs.length ? <JobLedger jobs={landing.jobs} companySlugs={companySlugs} /> : null}

      {landing && landing.related.length ? (
        <section aria-labelledby="related-title" className={styles.related}>
          <h2 id="related-title" className={styles.relatedTitle}>
            Related pages
          </h2>
          <ul>
            {landing.related.map((r) => (
              <li key={r.href}>
                <Link href={r.href}>{r.label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {landing ? <JobPostings jobs={landing.jobs} /> : null}
    </div>
  );
}
