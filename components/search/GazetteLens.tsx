"use client";

import {
  experienceOrLevel,
  fmtDay,
  fmtLongDay,
  fmtNum,
  fmtTime,
  isoOrEmpty,
  matchLabel,
  placesText,
  postedOf,
  skillsOf,
  typeLabel,
  workplaceLabel,
} from "../../lib/format.ts";
import type { ResultJob } from "../../lib/results.ts";
import styles from "./Gazette.module.css";

/** Three hand-drawn loops, so neighbouring ads are not circled identically. */
const LOOPS = [
  "M 10,52 C 8,20 62,5 104,6 C 150,7 194,20 193,50 C 192,82 146,96 98,95 C 50,94 7,80 7,55 C 7,38 24,22 46,15",
  "M 14,46 C 20,16 70,4 110,5 C 158,6 196,24 194,52 C 192,80 150,95 100,96 C 46,97 6,78 8,50 C 9,30 30,17 58,11",
  "M 8,56 C 4,24 54,6 98,5 C 146,4 195,18 195,48 C 195,84 152,97 102,96 C 52,95 10,84 9,58 C 8,40 20,26 38,18",
];

/**
 * Lens 2: "The OpenRoles Gazette, Situations Vacant". Warm paper, serif headlines, ruled columns of
 * classified notices. Hovering or focusing a notice draws an ink circle round it, the way a reader
 * marks the paper. Only a posting's opening lines appear here; the rest is on the employer's page.
 */
export function GazetteLens({ jobs, lastRefresh, open, companies, searching }: { jobs: ResultJob[]; lastRefresh: string | null; open: number | null; companies: number | null; searching: boolean }) {
  return (
    <div className={styles.paper} data-busy={searching || undefined}>
      <header className={styles.masthead}>
        <div className={styles.ears}>
          <p>India edition</p>
          <p>Price: nothing. No sign-up.</p>
        </div>
        <p className={styles.nameplate} aria-hidden="true">
          The OpenRoles Gazette
        </p>
        <p className={styles.dateline}>
          {lastRefresh ? (
            <>
              <time dateTime={lastRefresh}>{fmtLongDay(lastRefresh)}</time>
              <span aria-hidden="true"> · </span>
              <span>Edition of {fmtTime(lastRefresh)}</span>
            </>
          ) : (
            <span>Read from employers&rsquo; own careers boards</span>
          )}
          {open ? (
            <>
              <span aria-hidden="true"> · </span>
              <span>
                {fmtNum(open)} situations in the last 30 days{companies ? ` from ${fmtNum(companies)} employers` : ""}
              </span>
            </>
          ) : null}
        </p>
      </header>
      <h2 className={styles.section}>
        <span className="vh">The OpenRoles Gazette: </span>Situations Vacant
      </h2>
      <ol className={styles.columns}>
        {jobs.map((j, i) => {
          const place = placesText(j, 3);
          const exp = experienceOrLevel(j);
          const skills = j.why?.length ? [] : skillsOf(j);
          const facts = [
            exp && /^\d/.test(exp) ? `${exp}’ experience` : exp,
            skills.length ? `Skills: ${skills.join(", ")}` : "",
            workplaceLabel(j.workplace),
            typeLabel(j.employment_type),
            j.salary,
          ]
            .filter(Boolean)
            .join(". ");
          return (
            <li key={j.id} className={styles.ad}>
              <article aria-labelledby={`ad-${j.id}`}>
                <h3 id={`ad-${j.id}`} className={styles.headline}>
                  <a href={j.url} target="_blank" rel="noopener">
                    {j.title}
                    <span className="vh"> (opens the employer&rsquo;s page in a new tab)</span>
                  </a>
                </h3>
                <p className={styles.lede}>
                  <span className={styles.firm}>{j.company}</span>, {place}.{facts ? ` ${facts}.` : ""}
                </p>
                {j.snippet ? <p className={styles.snippet}>&ldquo;{j.snippet.trim()}&hellip;&rdquo;</p> : null}
                {j.match ? (
                  <p className={styles.why}>
                    <em>{matchLabel(j.match)}</em>
                    {j.why?.length ? `: ${j.why.join("; ")}` : ""}
                  </p>
                ) : null}
                <p className={styles.foot}>
                  <time dateTime={isoOrEmpty(postedOf(j))}>Posted {fmtDay(postedOf(j))}</time>
                  <a className={styles.apply} href={j.apply_url} target="_blank" rel="noopener">
                    Apply at {j.company}&rsquo;s own site<span className="vh"> (opens in a new tab)</span>
                    <span aria-hidden="true"> ↗</span>
                  </a>
                </p>
              </article>
              <svg className={styles.circle} viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d={LOOPS[i % LOOPS.length]} pathLength={1} />
              </svg>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
