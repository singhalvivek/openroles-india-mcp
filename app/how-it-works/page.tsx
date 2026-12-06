import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "../../components/JsonLd.tsx";
import { REPO_URL } from "../../src/config.ts";
import { getHomeStats } from "../../lib/data.ts";
import { LIMITS, LISTED_DAYS, MCP_URL, SOURCES } from "../../lib/env.ts";
import { fmtNum, fmtStamp } from "../../lib/format.ts";
import { faqLd } from "../../lib/jsonld.ts";
import { pageMeta } from "../../lib/meta.ts";
import styles from "../prose.module.css";

export const revalidate = 7200;

export const metadata: Metadata = pageMeta({
  title: "How it works",
  description:
    "Where the jobs come from, what is and is not included, how fresh the index is, how matches are decided, the limits, and what is stored about you (almost nothing).",
  path: "/how-it-works",
});

const sources = `${SOURCES.slice(0, -1).join(", ")} and ${SOURCES.at(-1)}`;

/** Questions and answers: shown on the page and given to search engines as FAQPage data. */
const FAQ: { q: string; a: string }[] = [
  {
    q: "Where do the jobs come from?",
    a: `From employers' own careers boards on ${sources}, read through the public feeds those systems publish for each employer. Every job links back to the employer's own page.`,
  },
  {
    q: "Why is a job I saw on a job portal not here?",
    a: "Job portals such as Naukri, LinkedIn and Indeed are not sources: their terms forbid automated reading, so a job posted only there is not here. Employers whose careers pages run on other systems (Keka, Zoho Recruit, Darwinbox, Workday and others) are not covered yet.",
  },
  {
    q: "How fresh is it?",
    a: "The index is refreshed every 2 hours. A job leaves the index when its employer's board stops listing it; a board that cannot be read keeps its jobs until the next successful read.",
  },
  {
    q: "Does this site copy job descriptions?",
    a: "No. Pages show the title, employer, cities, level, experience, the opening lines of the posting, the date and the employer's own link. The full text stays on the employer's page.",
  },
  {
    q: "Can I apply here?",
    a: "No. Every apply link opens the employer's own site, and this site never sees an application.",
  },
  {
    q: "Does it cost anything, or need an account?",
    a: `No and no. There are limits instead: ${LIMITS.perMinute} searches a minute and ${LIMITS.perDay} a day for each connection.`,
  },
  {
    q: "Can I get new jobs as they come?",
    a: "Yes, with a feed reader and no account: every search has an RSS feed (the \"Follow this search\" link under the results), and city, role and company pages announce theirs. New jobs show up as new items after each refresh.",
  },
  {
    q: "What is stored about me?",
    a: "No account and no cookies of the site's own. To apply the limits, your network address is combined with a secret and hashed into a short key that lasts a minute or a day; the address itself is not stored. Daily counts of searches by tool, city and role are kept for 90 days, with no caller key in them.",
  },
  {
    q: "What do strong and partial match mean?",
    a: "A strong match meets every filter you set. A partial one meets them loosely: a nearby role, a skill the job only mentions, a year more experience than you gave. Each result says why it matched.",
  },
  {
    q: "Can I use it from an AI assistant?",
    a: `Yes. It is also an MCP server at ${MCP_URL}, for Claude, ChatGPT, Cursor and other clients.`,
  },
  {
    q: "Is the code open?",
    a: "Yes, under the MIT licence, together with the list of employers' boards it reads.",
  },
];

const SECTIONS = [
  { id: "sources", title: "Where the jobs come from" },
  { id: "included", title: "What is in, and what is not" },
  { id: "freshness", title: "How fresh it is" },
  { id: "matching", title: "How matches are decided" },
  { id: "limits", title: "Limits" },
  { id: "privacy", title: "Privacy" },
  { id: "questions", title: "Questions" },
];

export default async function HowItWorksPage() {
  const stats = await getHomeStats();
  return (
    <div className={`wrap ${styles.page}`}>
      <JsonLd data={faqLd(FAQ)} />
      <header className={styles.head}>
        <p className="label">About the index</p>
        <h1 className={styles.title}>How it works</h1>
        <p className={styles.lede}>
          A program reads employers&rsquo; own careers boards every 2 hours, keeps the jobs located in India, and works out each one&rsquo;s role,
          level, experience and skills from its text, by rules rather than a language model.
          {stats && stats.open > 0
            ? ` Right now that is ${fmtNum(stats.open)} open jobs posted in the last ${LISTED_DAYS} days, at ${fmtNum(stats.companies)} employers.`
            : ""}
        </p>
      </header>

      <div className={styles.body}>
        <nav aria-label="On this page" className={styles.toc}>
          <ol>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>

        <div>
          <section id="sources" aria-labelledby="sources-h" className={styles.section}>
            <h2 id="sources-h">Where the jobs come from</h2>
            <p>
              Many employers run their careers pages on an applicant tracking system that publishes the jobs through a public feed. This index reads
              those feeds for {sources}: one read per employer&rsquo;s board per refresh, a few requests at a time, with a user agent that says who is
              reading and where to write.
            </p>
            <p>
              The list of employers was built from boards named in public web archives, each checked for a job in India, and is kept in the open
              alongside the code. Boards that repost other employers&rsquo; jobs (aggregators, staffing portals) are left out on purpose.
            </p>
          </section>

          <section id="included" aria-labelledby="included-h" className={styles.section}>
            <h2 id="included-h">What is in, and what is not</h2>
            <h3>In</h3>
            <ul>
              <li>Jobs located in India, in a named city or anywhere in India, including remote ones open to India.</li>
              <li>Jobs posted in the last 90 days that the employer still lists.</li>
              <li>One entry per opening: the same job posted for several cities shows once, with every city.</li>
            </ul>
            <h3>Not in</h3>
            <ul>
              <li>Jobs only on portals such as Naukri, LinkedIn, Indeed, Apna, Instahyre, foundit or Cutshort, whose terms forbid automated reading.</li>
              <li>
                Employers on systems with no public job feed, including the Indian ones most used here (Keka, Zoho Recruit, Darwinbox), and large
                employers on Workday and similar.
              </li>
              <li>Test postings (&ldquo;do not apply&rdquo;), and boards abandoned with only year-old jobs.</li>
              <li>
                The full job descriptions. Pages here show a posting&rsquo;s opening lines and its facts; the whole text is on the employer&rsquo;s
                page, one click away.
              </li>
            </ul>
          </section>

          <section id="freshness" aria-labelledby="freshness-h" className={styles.section}>
            <h2 id="freshness-h">How fresh it is</h2>
            <p>
              Every 2 hours a scheduled job reads every board again and writes only what changed: new jobs, jobs no longer listed, jobs that were
              edited. A job closes when its board stops listing it. If a board cannot be read, its jobs stay as they were until a read succeeds, so a
              brief outage at an employer does not empty its listings.
            </p>
            {stats?.lastRefresh ? (
              <p>
                The last refresh finished at <time dateTime={stats.lastRefresh}>{fmtStamp(stats.lastRefresh)}</time>. The{" "}
                <Link href="/status">status page</Link> has the details.
              </p>
            ) : null}
            <p>
              Each job carries the date its employer first published it where the board gives one, otherwise the date the index first saw it.
            </p>
          </section>

          <section id="matching" aria-labelledby="matching-h" className={styles.section}>
            <h2 id="matching-h">How matches are decided</h2>
            <p>
              Each job&rsquo;s role, level, years of experience, skills, workplace (remote, hybrid, on site) and employment type are read from its
              title and text by rules, the same way every time, and can be checked. A job the rules cannot place gets no role rather than a wrong one.
            </p>
            <ul>
              <li>
                <strong>Words</strong> count most in the title, then in the skills and requirements, then in the rest of the job&rsquo;s own text. The
                company&rsquo;s standard paragraphs (about us, benefits) are not searched.
              </li>
              <li>
                <strong>Strong</strong> matches meet every filter. <strong>Partial</strong> ones meet them loosely, such as a nearby role (full stack for
                backend) or a skill the job mentions but does not require, and come after the strong ones.
              </li>
              <li>
                <strong>Your experience</strong> finds jobs asking for up to that many years; a job that states none is judged by its level.
              </li>
            </ul>
          </section>

          <section id="limits" aria-labelledby="limits-h" className={styles.section}>
            <h2 id="limits-h">Limits</h2>
            <p>
              Searching is free and needs no account. To keep it that way for everyone, each connection gets {LIMITS.perMinute} searches a minute and{" "}
              {LIMITS.perDay} a day, on the site and through the <Link href="/connect">MCP server</Link> alike (counted separately). Over the limit,
              the answer says how long to wait. Pages themselves are not limited: they are served from a cache rebuilt every 2 hours.
            </p>
          </section>

          <section id="privacy" aria-labelledby="privacy-h" className={styles.section}>
            <h2 id="privacy-h">Privacy</h2>
            <ul>
              <li>No accounts, no sign-in, no profiles.</li>
              <li>
                The site sets no cookies of its own and runs no advertising or tracking scripts. The hosting provider, Vercel, may set what it needs to
                serve and protect the site.
              </li>
              <li>
                To apply the limits, your network address is combined with a secret and hashed into a short key. The key lasts a minute or a day; the
                address itself is never stored, and this site does not write it to its logs.
              </li>
              <li>
                What is counted: searches per day by tool, and the cities and roles searched for, kept 90 days, with no caller key in them. Nothing
                about who searched.
              </li>
              <li>Apply links take you straight to the employer; what you send them is between you and them.</li>
            </ul>
          </section>

          <section id="questions" aria-labelledby="questions-h" className={styles.section}>
            <h2 id="questions-h">Questions</h2>
            <dl className={styles.faq}>
              {FAQ.map((f) => (
                <div key={f.q}>
                  <dt>{f.q}</dt>
                  <dd>{f.a}</dd>
                </div>
              ))}
            </dl>
            <p>
              Something wrong or missing? The code and the list of employers are on <a href={REPO_URL}>GitHub</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
