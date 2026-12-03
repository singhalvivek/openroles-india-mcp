import type { Metadata } from "next";
import Link from "next/link";
import { getCities, getStatusStats } from "../../lib/data.ts";
import { LISTED_DAYS } from "../../lib/env.ts";
import { fmtNum, fmtStamp } from "../../lib/format.ts";
import { pageMeta } from "../../lib/meta.ts";
import styles from "../prose.module.css";

/** Rebuilt at most every 15 minutes, so the last refresh shown is never far behind. */
export const revalidate = 900;

export const metadata: Metadata = pageMeta({
  title: "Index status",
  description: "How many open jobs, employers and cities the index holds, and when it was last refreshed from employers' careers boards.",
  path: "/status",
});

const TWO_HOURS = 2 * 3600_000;

export default async function StatusPage() {
  const [stats, cities] = await Promise.all([getStatusStats(), getCities(12)]);
  const last = stats?.lastRefresh ?? null;
  const next = last ? new Date(new Date(last).getTime() + TWO_HOURS).toISOString() : null;

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <p className="label">Status</p>
        <h1 className={styles.title}>Index status</h1>
        <p className={styles.lede}>
          {stats
            ? "What the job index holds right now, and when it was last read from employers' boards."
            : "The index could not be read just now. If this lasts more than a few minutes, the database or its connection is down; jobs are not lost, and the next refresh fills the pages again."}
        </p>
      </header>

      {stats ? (
        <section aria-labelledby="numbers-h" className={styles.section}>
          <h2 id="numbers-h">Numbers</h2>
          <table className={styles.stats}>
            <caption className="vh">Index size and freshness</caption>
            <tbody>
              <tr>
                <th scope="row">Open jobs posted in the last {LISTED_DAYS} days</th>
                <td>{fmtNum(stats.open)}</td>
              </tr>
              <tr>
                <th scope="row">Employers with such jobs</th>
                <td>{fmtNum(stats.companies)}</td>
              </tr>
              <tr>
                <th scope="row">Cities with such jobs</th>
                <td>{fmtNum(stats.cities)}</td>
              </tr>
              <tr>
                <th scope="row">Posted today</th>
                <td>{fmtNum(stats.postedToday)}</td>
              </tr>
              <tr>
                <th scope="row">Last refresh finished</th>
                <td>{last ? <time dateTime={last}>{fmtStamp(last)}</time> : "not yet"}</td>
              </tr>
              <tr>
                <th scope="row">Next refresh due around</th>
                <td>{next ? <time dateTime={next}>{fmtStamp(next)}</time> : "within 2 hours"}</td>
              </tr>
            </tbody>
          </table>
          <p className={styles.small}>
            Refreshes run every 2 hours. This page is rebuilt at most every 15 minutes; the job pages every 2 hours.
          </p>
        </section>
      ) : null}

      {cities.length ? (
        <section aria-labelledby="cities-h" className={styles.section}>
          <h2 id="cities-h">Busiest cities</h2>
          <table className={styles.stats}>
            <caption className="vh">Open jobs by city</caption>
            <tbody>
              {cities.map((c) => (
                <tr key={c.slug}>
                  <th scope="row">
                    <Link href={`/jobs/${c.slug}`}>{c.city}</Link>
                  </th>
                  <td>{fmtNum(c.open)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section aria-labelledby="endpoints-h" className={styles.section}>
        <h2 id="endpoints-h">Endpoints</h2>
        <ul>
          <li>
            <code>/mcp</code>: the MCP server, JSON-RPC over POST. <Link href="/connect">How to connect</Link>.
          </li>
          <li>
            <code>/api/search</code>: the site&rsquo;s own search, limited per connection.
          </li>
          <li>
            <a href="/llms.txt">
              <code>/llms.txt</code>
            </a>
            : the site described for language models.
          </li>
        </ul>
      </section>
    </div>
  );
}
