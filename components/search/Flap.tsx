"use client";

import { useEffect, useRef } from "react";
import styles from "./Board.module.css";

const FLAP_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const STEP_MS = 55;

/** Cut to a board column's width, as a real board would. */
export const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Change a tile's character in its own text node, which React keeps a reference to. */
const put = (el: HTMLElement, v: string) => {
  const n = el.firstChild;
  if (n && n.nodeType === Node.TEXT_NODE) {
    if (n.nodeValue !== v) n.nodeValue = v;
  } else el.textContent = v;
};

/**
 * Text as split-flap tiles. The server renders the final characters; in the browser, when the text
 * first appears or changes, each tile runs through a few random characters before settling, left
 * to right, after `delay` ms (so rows fill one after another). The tiles are decoration
 * (aria-hidden); the real text sits beside them for screen readers, copy and find.
 */
export function Flap({ text, max, delay = 0, className }: { text: string; max: number; delay?: number; className?: string }) {
  const shown = clip(text.toUpperCase(), max);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || reduced()) return;
    const tiles = Array.from(root.querySelectorAll<HTMLElement>("[data-c]"));
    const finals = tiles.map((t) => t.dataset.c ?? "");
    // Each tile settles a little after the one before it, with some unevenness, like real flaps.
    const settle = finals.map((_, i) => 140 + i * 24 + Math.random() * 160);
    const start = performance.now() + delay;
    let last = 0;
    let raf = 0;
    const tick = (now: number) => {
      const t = now - start;
      if (now - last >= STEP_MS) {
        last = now;
        let pending = false;
        tiles.forEach((el, i) => {
          const final = finals[i]!;
          if (t >= settle[i]!) {
            put(el, final);
            el.removeAttribute("data-moving");
          } else {
            pending = true;
            put(el, t < 0 ? " " : FLAP_CHARS[(Math.random() * FLAP_CHARS.length) | 0]!);
            el.setAttribute("data-moving", "");
          }
        });
        if (!pending) return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      // Settle on what the tile says now (React may already have changed it), never on old text.
      tiles.forEach((el) => {
        put(el, el.dataset.c ?? "");
        el.removeAttribute("data-moving");
      });
    };
  }, [shown, delay]);

  const words = shown.split(/\s+/).filter(Boolean);
  return (
    <span className={className}>
      <span ref={ref} className={styles.flaps} aria-hidden="true" title={text.length > max ? text : undefined}>
        {words.map((w, wi) => (
          <span key={wi} className={styles.word}>
            {Array.from(w).map((c, ci) => (
              <span key={ci} className={styles.tile} data-c={c}>
                {c}
              </span>
            ))}
          </span>
        ))}
      </span>
      <span className="vh">{text}</span>
    </span>
  );
}
