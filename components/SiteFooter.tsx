import Link from "next/link";
import { REPO_URL } from "../src/config.ts";
import { SOURCES } from "../lib/env.ts";
import styles from "./SiteFooter.module.css";

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`wrap ${styles.grid}`}>
        <div className={styles.about}>
          <p>
            Jobs located in India, read every 2 hours from employers&rsquo; own careers boards on {SOURCES.slice(0, -1).join(", ")} and{" "}
            {SOURCES.at(-1)}. Each listing links to the employer&rsquo;s own page; this site shows only a posting&rsquo;s opening lines.
          </p>
          <p className={styles.small}>Not affiliated with the employers listed. No accounts, and no cookies of its own. Open source under the MIT licence.</p>
        </div>
        <nav aria-label="Footer">
          <ul className={styles.links}>
            <li>
              <Link href="/">Search</Link>
            </li>
            <li>
              <Link href="/connect">Use from Claude, ChatGPT or Cursor</Link>
            </li>
            <li>
              <Link href="/how-it-works">How it works</Link>
            </li>
            <li>
              <Link href="/status">Index status</Link>
            </li>
            <li>
              <a href="/llms.txt">llms.txt</a>
            </li>
            <li>
              <a href={REPO_URL}>Source code on GitHub</a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
