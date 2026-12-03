"use client";

import { useEffect, useState } from "react";
import styles from "./Home.module.css";

export interface DemoJob {
  title: string;
  company: string;
  place: string;
  experience: string;
  posted: string;
  url: string;
}
export interface DemoExample {
  /** What a person would type to their assistant. */
  prompt: string;
  /** The tool call the assistant makes, as shown ("role: backend, city: Pune"). */
  call: string;
  total: number;
  jobs: DemoJob[];
  /** The same jobs on this site. */
  href: string;
}

/**
 * What asking an AI assistant looks like once the server is added: the question, the tool call it
 * makes, and the answer. The answers are real: today's newest jobs for each question, from the index.
 */
export function AskDemo({ examples }: { examples: DemoExample[] }) {
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState(examples[0]?.prompt.length ?? 0);
  const ex = examples[i];

  // The question types itself out when another is chosen (not on first paint, not with reduced motion).
  useEffect(() => {
    if (!ex) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setTyped(ex.prompt.length);
    let n = typed >= ex.prompt.length ? ex.prompt.length : 0;
    if (n === ex.prompt.length) return;
    const t = window.setInterval(() => {
      n += 2;
      setTyped(Math.min(n, ex.prompt.length));
      if (n >= ex.prompt.length) window.clearInterval(t);
    }, 18);
    return () => window.clearInterval(t);
    // Only a change of example restarts the typing.
  }, [i]);

  if (!ex) return null;
  const done = typed >= ex.prompt.length;
  return (
    <figure className={styles.demo} aria-labelledby="demo-caption">
      <div className={styles.demoTry} role="group" aria-label="Example questions">
        {examples.map((e, k) => (
          <button
            key={e.prompt}
            type="button"
            className={styles.demoChip}
            aria-pressed={k === i}
            onClick={() => {
              if (k === i) return;
              setTyped(0);
              setI(k);
            }}
          >
            {e.prompt}
          </button>
        ))}
      </div>

      <div className={styles.transcript}>
        <p className={styles.who}>You</p>
        <p className={styles.said}>
          {ex.prompt.slice(0, typed)}
          {!done ? <span className={styles.caret} aria-hidden="true" /> : null}
        </p>

        <p className={styles.who}>Your AI assistant, using OpenRoles India</p>
        <p className={styles.call} data-shown={done}>
          <span className={styles.callName}>search_jobs</span>({ex.call})
        </p>
        <div className={styles.answer} data-shown={done} aria-live="polite">
          <p>
            I found <strong>{ex.total.toLocaleString("en-IN")} open jobs</strong> posted in the last 30 days. The newest:
          </p>
          <ol className={styles.answerJobs}>
            {ex.jobs.map((j) => (
              <li key={j.url}>
                <a href={j.url} target="_blank" rel="noopener noreferrer" className={styles.answerTitle}>
                  {j.title}
                </a>
                <span className={styles.answerFacts}>
                  {[j.company, j.place, j.experience, j.posted].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ol>
          <p className={styles.answerMore}>
            Each one links to the employer&rsquo;s own posting. <a href={ex.href}>See all {ex.total.toLocaleString("en-IN")} on this site</a>
          </p>
        </div>
      </div>
      <figcaption id="demo-caption" className={styles.demoCaption}>
        A real answer from today&rsquo;s index. Your assistant words it its own way.
      </figcaption>
    </figure>
  );
}
