"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { fmtBoardDay, fmtTime, isoOrEmpty, postedOf, skillsOf, workplaceLabel } from "../../lib/format.ts";
import type { ResultJob } from "../../lib/results.ts";
import styles from "./Board.module.css";
import { Flap } from "./Flap.tsx";

const SHORT_LEVEL: Record<string, string> = { intern: "Intern", entry: "Entry", mid: "Mid", senior: "Senior", lead: "Lead", manager: "Manager" };
/** Rows below this flip no more: they are off screen by the time they would. */
const FLIP_ROWS = 16;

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

const noSubscribe = () => () => {};
/** False while React hydrates the page's own HTML, true for anything drawn in the browser after. */
const useDrawnHere = () => useSyncExternalStore(noSubscribe, () => true, () => false);

/**
 * Lens 1: an Indian railway station's departure board. A real table (row header: the position),
 * set as plain text in the board's face: the position in near-white, the employer and the remarks
 * in amber, the rest in a quieter amber. When rows arrive or change, split-flap tiles flip over the
 * text for a moment and settle. On phones each row stacks: the position, then employer, city and
 * experience, with Apply to the right.
 */
export function BoardLens({ jobs, lastRefresh, busy }: { jobs: ResultJob[]; lastRefresh: string | null; busy: boolean }) {
  const hydrating = !useDrawnHere();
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
        <caption className="vh">
          Openings, one per row: position, employer, city, experience, date posted, remarks, and a link to apply on the employer&rsquo;s site.
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader" className={styles.hPosition}>
              Position
            </th>
            <th scope="col" role="columnheader" className={styles.hCompany}>
              Employer
            </th>
            <th scope="col" role="columnheader" className={styles.hCity}>
              City
            </th>
            <th scope="col" role="columnheader" className={styles.hExp}>
              <span aria-hidden="true">Exp.</span>
              <span className="vh">Experience</span>
            </th>
            <th scope="col" role="columnheader" className={styles.hPosted}>
              Posted
            </th>
            <th scope="col" role="columnheader" className={styles.hRemark}>
              Remarks
            </th>
            <th scope="col" role="columnheader" className={styles.hApply}>
              <span className="vh">Apply</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {jobs.map((j, i) => {
            const c = cells(j);
            const d = Math.min(i, FLIP_ROWS) * 55;
            const still = i >= FLIP_ROWS;
            const flap = { still, hydrating };
            const why = j.why?.length ? j.why.join(" · ") : skillsOf(j).join(" · ");
            return (
              <tr key={j.id} role="row" className={styles.row} style={{ "--i": Math.min(i, 14) } as CSSProperties}>
                <th role="rowheader" scope="row" className={styles.position}>
                  <a href={j.url} target="_blank" rel="noopener" className={styles.jobLink}>
                    <Flap text={j.title} delay={d} {...flap} />
                    <span className="vh"> (opens the employer&rsquo;s page in a new tab)</span>
                  </a>
                  {why ? <span className={styles.why}>{why}</span> : null}
                </th>
                <td role="cell" className={styles.company}>
                  <Flap text={j.company} delay={d + 60} {...flap} />
                </td>
                <td role="cell" className={styles.city} title={j.cities.length > 1 ? j.cities.join(", ") : undefined}>
                  <Flap text={c.city} delay={d + 100} {...flap} />
                </td>
                <td role="cell" className={styles.exp}>
                  <Flap text={c.exp} delay={d + 130} {...flap} />
                </td>
                <td role="cell" className={styles.posted}>
                  <time dateTime={isoOrEmpty(postedOf(j))}>
                    <Flap text={c.posted} delay={d + 150} {...flap} />
                  </time>
                </td>
                <td role="cell" className={styles.remark} data-match={j.match}>
                  <Flap text={c.remark} delay={d + 170} {...flap} />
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
