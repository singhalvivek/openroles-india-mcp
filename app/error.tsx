"use client";

import Link from "next/link";
import { useEffect } from "react";
import styles from "./notices.module.css";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: unknown }).digest ?? "") : "";
  return (
    <div className={`wrap ${styles.page}`}>
      <p className={styles.tiles} aria-hidden="true">
        {"DELAYED".split("").map((c, i) => (
          <span key={i}>{c}</span>
        ))}
      </p>
      <h1 className={styles.title}>Something went wrong on our side</h1>
      <p className={styles.text}>
        This page could not be put together just now, most likely because the job index did not answer in time. Nothing you did caused it. Trying
        again usually works.
      </p>
      <div className={styles.actions}>
        <button type="button" className="button" onClick={() => retry()}>
          Try again
        </button>
        <Link href="/" className="button" data-variant="quiet">
          Go to the search
        </Link>
      </div>
      {digest ? <p className={styles.small}>Reference: {digest}</p> : null}
    </div>
  );
}
