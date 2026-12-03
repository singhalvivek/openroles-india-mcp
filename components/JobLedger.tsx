import Link from "next/link";
import { experienceOrLevel, fmtDay, isoOrEmpty, placesText, postedOf, skillsOf, typeLabel, workplaceLabel } from "../lib/format.ts";
import type { ResultJob } from "../lib/results.ts";
import styles from "./JobLedger.module.css";

/**
 * The landing pages' list of jobs: a ruled ledger, one job per line, dated on the right. Only the
 * opening lines of each posting; the title opens the employer's own page, the employer's name its
 * page here (when `companySlugs` names it).
 */
export function JobLedger({
  jobs,
  headingLevel = 2,
  companySlugs = {},
}: {
  jobs: ResultJob[];
  headingLevel?: 2 | 3;
  companySlugs?: Record<string, string>;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <ol className={styles.ledger}>
      {jobs.map((j) => {
        const skills = skillsOf(j);
        const facts = [
          placesText(j, 3),
          experienceOrLevel(j),
          j.cities.length ? workplaceLabel(j.workplace) : "",
          typeLabel(j.employment_type),
          j.salary,
          skills.length ? skills.join(", ") : "",
        ].filter(Boolean);
        const posted = postedOf(j);
        return (
          <li key={j.id} className={styles.job}>
            <div className={styles.main}>
              <H className={styles.title}>
                <a href={j.url} target="_blank" rel="noopener">
                  {j.title}
                  <span className="vh"> (opens the employer&rsquo;s page in a new tab)</span>
                </a>
              </H>
              <p className={styles.facts}>
                <span className={styles.company}>
                  {companySlugs[j.company] ? <Link href={`/companies/${companySlugs[j.company]}`}>{j.company}</Link> : j.company}
                </span>
                {facts.map((f, i) => (
                  <span key={i}>{f}</span>
                ))}
              </p>
              {j.snippet ? <p className={styles.snippet}>{j.snippet.trim()}&hellip;</p> : null}
            </div>
            <div className={styles.side}>
              <time dateTime={isoOrEmpty(posted)} className={styles.date}>
                {fmtDay(posted)}
              </time>
              <a className={styles.apply} href={j.apply_url} target="_blank" rel="noopener">
                Apply on {j.company}&rsquo;s site<span className="vh"> (opens in a new tab)</span>
                <span aria-hidden="true"> ↗</span>
              </a>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
