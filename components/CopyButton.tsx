"use client";

import { useEffect, useState } from "react";
import styles from "./CopyButton.module.css";

/** Copies `text` to the clipboard and says so, politely, to screen readers too. */
export function CopyButton({ text, what }: { text: string; what: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = window.setTimeout(() => setState("idle"), 2500);
    return () => window.clearTimeout(t);
  }, [state]);
  return (
    <span className={styles.wrap}>
      <button
        type="button"
        className={styles.button}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState("done");
          } catch {
            setState("failed");
          }
        }}
      >
        Copy<span className="vh"> {what}</span>
      </button>
      <span role="status" className={styles.said}>
        {state === "done" ? "Copied" : state === "failed" ? "Select and copy it by hand" : ""}
      </span>
    </span>
  );
}

/** A block of text to paste somewhere, with its copy button. */
export function CopyBlock({ text, what, label }: { text: string; what: string; label?: string }) {
  return (
    <div className={styles.block}>
      {label ? <p className={styles.label}>{label}</p> : null}
      <pre className={styles.pre}>
        <code>{text}</code>
      </pre>
      <CopyButton text={text} what={what} />
    </div>
  );
}
