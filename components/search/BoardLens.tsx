"use client";

import type { CSSProperties } from "react";
import { fmtBoardDay, fmtTime, postedOf, skillsOf, workplaceLabel } from "../../lib/format.ts";
import type { ResultJob } from "../../lib/results.ts";
import styles from "./Board.module.css";
import { Flap } from "./Flap.tsx";

const SHORT_LEVEL: Record<string, string> = { intern: "Intern", entry: "Entry", mid: "Mid", senior: "Senior", lead: "Lead", manager: "Manager" };

function cells(j: ResultJob) {
  const city = j.cities.length ? `${j.cities[0]}${j.cities.length > 1 ? ` +${j.cities.length - 1}` : ""}` : j.workplace === "remote" ? "Remote" : "India";
  const exp = j.experience ? j.experience.replace(/\s*years?$/, " yrs") : j.level ? (SHORT_LEVEL[j.level] ?? j.level) : "—";
  const remark =
    j.match === "strong"
      ? "Strong match"
      : j.match === "partial"
        ? "Partial match"
        : workplaceLabel(j.workplace) || (j.employment_type === "internship" ? "Internship" : j.employment_type === "contract" ? "Contract" : "Open");
  return { city, exp, posted: fmtBoardDay(postedOf(j)), remark };
}

/**
 * Lens 1: an Indian railway station's departure board. A real table underneath (row header: the
 * position); amber split-flap characters on charcoal as decoration; on phones each row stacks.
 */
export function BoardLens({ jobs, lastRefresh, busy }: { jobs: ResultJob[]; lastRefresh: string | null; busy: boolean }) {
  return (
    <div className={styles.board} data-busy={busy || undefined}>
      <h2 className="vh">Departure board of openings</h2>
      <div className={styles.head}>
        <p className={styles.title}>
          <span lang="hi" className={styles.hindi}>
            रिक्तियाँ
          </span>
          <span>Openings</span>
        </p>
        {lastRefresh ? (
          <p className={styles.clock}>
            Updated <time dateTime={lastRefresh}>{fmtTime(lastRefresh)}</time>
          </p>
        ) : null}
      </div>
      <table className={styles.table} role="table">
        <caption className="vh">Openings, one per row: employer, position, city, experience, date posted, remarks, and a link to apply on the employer&rsquo;s site.</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              Employer
            </th>
            <th scope="col" role="columnheader">
              Position
            </th>
            <th scope="col" role="columnheader">
              City
            </th>
            <th scope="col" role="columnheader">
              Experience
            </th>
            <th scope="col" role="columnheader">
              Posted
            </th>
            <th scope="col" role="columnheader">
              Remarks
            </th>
            <th scope="col" role="columnheader">
              <span className="vh">Apply</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {jobs.map((j, i) => {
            const c = cells(j);
            const d = Math.min(i, 14) * 70;
            const why = j.why?.length ? j.why.join(" · ") : skillsOf(j).join(" · ");
            return (
              <tr key={j.id} role="row" className={styles.row} style={{ "--i": Math.min(i, 14) } as CSSProperties}>
                <td role="cell" className={styles.company}>
                  <Flap text={j.company} max={20} delay={d} />
                </td>
                <th role="rowheader" scope="row" className={styles.position}>
                  <a href={j.url} target="_blank" rel="noopener" className={styles.jobLink}>
                    <Flap text={j.title} max={40} delay={d + 40} />
                    <span className="vh"> (opens the employer&rsquo;s page in a new tab)</span>
                  </a>
                  {why ? <span className={styles.why}>{why}</span> : null}
                </th>
                <td role="cell" className={styles.city}>
                  <Flap text={c.city} max={16} delay={d + 80} />
                </td>
                <td role="cell" className={styles.exp}>
                  <Flap text={c.exp} max={9} delay={d + 100} />
                </td>
                <td role="cell" className={styles.posted}>
                  <Flap text={c.posted} max={6} delay={d + 120} />
                </td>
                <td role="cell" className={styles.remark} data-match={j.match}>
                  <Flap text={c.remark} max={13} delay={d + 140} />
                </td>
                <td role="cell" className={styles.apply}>
                  <a href={j.apply_url} target="_blank" rel="noopener">
                    Apply<span className="vh"> for {j.title} on {j.company}&rsquo;s own site (opens in a new tab)</span>
                    <span aria-hidden="true"> ↗</span>
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
