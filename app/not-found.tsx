import type { Metadata } from "next";
import Link from "next/link";
import styles from "./notices.module.css";

export const metadata: Metadata = {
  title: "No such page",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <div className={`wrap ${styles.page}`}>
      <p className={styles.tiles} aria-hidden="true">
        {"NOT LISTED".split("").map((c, i) => (c === " " ? <span key={i} className={styles.gap} /> : <span key={i}>{c}</span>))}
      </p>
      <h1 className={styles.title}>No such page</h1>
      <p className={styles.text}>
        Nothing is listed at this address. It may be an employer with no open jobs in India right now, a city or role the index does not know, or a
        link typed by hand.
      </p>
      <ul className={styles.links}>
        <li>
          <Link href="/">Search every open job</Link>
        </li>
        <li>
          <Link href="/jobs/bengaluru">Jobs in Bengaluru</Link>
        </li>
        <li>
          <Link href="/jobs/mumbai">Jobs in Mumbai</Link>
        </li>
        <li>
          <Link href="/how-it-works">How the index works</Link>
        </li>
      </ul>
    </div>
  );
}
