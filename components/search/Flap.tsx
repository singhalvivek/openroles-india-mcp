"use client";

import { useLayoutEffect, useRef } from "react";
import styles from "./Board.module.css";

const FLAP_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
/** How often a moving flap shows a new character. */
const STEP_MS = 50;
/** Only a long title's first characters flip; the rest simply appear with them. */
const MAX_TILES = 72;
/**
 * A board hydrated later than this after the page began loading stays still at first: by then the
 * visitor may already be reading it, and scrambling it would get in the way.
 */
const LATE_MS = 1500;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One clock for every flap on the board, rather than a frame loop each. */
const jobs = new Set<(now: number) => boolean>();
let raf = 0;
let lastStep = 0;
const tick = (now: number) => {
  raf = 0;
  if (now - lastStep >= STEP_MS) {
    lastStep = now;
    for (const job of jobs) if (!job(now)) jobs.delete(job);
  }
  if (jobs.size) raf = requestAnimationFrame(tick);
};
const schedule = (job: (now: number) => boolean) => {
  jobs.add(job);
  if (!raf) raf = requestAnimationFrame(tick);
};

/**
 * Run the flip once over `layer`: a row of split-flap tiles laid exactly over the text (same face,
 * same width, so the lines break in the same places), turning through a few characters and settling
 * left to right, then fading away to leave the plain text. Returns a function that stops it.
 */
function flip(host: HTMLElement, layer: HTMLElement, text: string, delay: number) {
  const chars = Array.from(text);
  const count = Math.min(chars.length, MAX_TILES);
  const tiles: { el: HTMLSpanElement; final: string; at: number }[] = [];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const c = chars[i]!;
    if (/\s/.test(c)) {
      frag.append(c);
      continue;
    }
    const el = document.createElement("span");
    el.className = styles.tile ?? "";
    // A blank flap is a no-break space: as wide as a letter, and no new place for the line to break.
    el.textContent = " ";
    frag.append(el);
    tiles.push({ el, final: c, at: delay + 90 + (i / Math.max(count, 1)) * 420 + Math.random() * 150 });
  }
  if (chars.length > count) frag.append(chars.slice(count).join(""));
  layer.replaceChildren(frag);
  host.setAttribute("data-flipping", "");

  const start = performance.now();
  let fade = 0;
  const done = () => {
    host.removeAttribute("data-flipping");
    layer.setAttribute("data-fading", "");
    fade = window.setTimeout(() => {
      layer.replaceChildren();
      layer.removeAttribute("data-fading");
    }, 240);
  };
  const job = (now: number) => {
    const t = now - start;
    let pending = false;
    for (const tile of tiles) {
      if (t >= tile.at) {
        if (tile.el.textContent !== tile.final) {
          tile.el.textContent = tile.final;
          tile.el.removeAttribute("data-moving");
        }
      } else {
        pending = true;
        if (t >= delay) {
          tile.el.textContent = FLAP_CHARS[(Math.random() * FLAP_CHARS.length) | 0]!;
          tile.el.setAttribute("data-moving", "");
        }
      }
    }
    if (!pending) done();
    return pending;
  };
  schedule(job);

  return () => {
    jobs.delete(job);
    window.clearTimeout(fade);
    layer.replaceChildren();
    layer.removeAttribute("data-fading");
    host.removeAttribute("data-flipping");
  };
}

/**
 * A board cell's text. At rest it is plain text, the real thing for reading, copying, finding,
 * screen readers and crawlers. When it first appears or changes in the browser, split-flap tiles
 * flip over it for a moment (after `delay` ms, so rows fill one after another) and fade away. The
 * tiles are decoration, hidden from assistive technology, and never drawn when motion is reduced.
 * `still` turns the flip off (rows far down the board); `hydrating` says the text came with the
 * page, which flips only if the page has only just loaded.
 */
export function Flap({ text, delay = 0, still = false, hydrating = false }: { text: string; delay?: number; still?: boolean; hydrating?: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  // Before paint, so new text never shows unflipped for a frame.
  useLayoutEffect(() => {
    const fromPage = first.current && hydrating;
    first.current = false;
    const h = host.current;
    const l = layer.current;
    if (!h || !l || still || reducedMotion()) return;
    if (fromPage && performance.now() > LATE_MS) return;
    return flip(h, l, text, delay);
    // Only a change of text flips the board; a new delay or a finished hydration does not.
  }, [text]);

  return (
    <span ref={host} className={styles.flap}>
      <span className={styles.text}>{text}</span>
      <span ref={layer} className={styles.flaps} aria-hidden="true" />
    </span>
  );
}
