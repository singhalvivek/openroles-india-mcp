"use client";

import { useRef, type KeyboardEvent } from "react";
import { pageHref, VIEWS, type SearchState, type View } from "../../lib/search-state.ts";
import styles from "./Search.module.css";

const NAMES: Record<View, { label: string; promise: string }> = {
  board: { label: "Departure board", promise: "the newest jobs, arriving like trains" },
  gazette: { label: "The Gazette", promise: "classified ads you can skim" },
  map: { label: "Map", promise: "pick a city" },
};

export const tabId = (v: View) => `lens-tab-${v}`;
export const PANEL_ID = "lens-panel";
const HEADING_ID = "lens-heading";

/** A small picture of each view, drawn in CSS: an amber row on the dark board, ruled serif columns, dots of different sizes. */
function Miniature({ view }: { view: View }) {
  if (view === "board")
    return (
      <span className={`${styles.mini} ${styles.miniBoard}`} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  if (view === "gazette")
    return (
      <span className={`${styles.mini} ${styles.miniGazette}`} aria-hidden="true">
        <b>Situations Vacant</b>
        <span>
          <i />
          <i />
          <i />
        </span>
      </span>
    );
  return (
    <span className={`${styles.mini} ${styles.miniMap}`} aria-hidden="true">
      <span>
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}

/**
 * The three views as three large choices above the results: a tab list (arrow keys, Home, End).
 * Each tab is also a link to the same search in that view, so the choice works before JavaScript
 * and can be opened in a new tab.
 */
export function LensTabs({ state, onSelect }: { state: SearchState; onSelect: (v: View) => void }) {
  const refs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const move = (to: View) => {
    onSelect(to);
    refs.current[to]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = VIEWS.indexOf(state.view);
    const next =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? VIEWS[(i + 1) % VIEWS.length]
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? VIEWS[(i - 1 + VIEWS.length) % VIEWS.length]
          : e.key === "Home"
            ? VIEWS[0]
            : e.key === "End"
              ? VIEWS[VIEWS.length - 1]
              : null;
    if (!next) return;
    e.preventDefault();
    move(next);
  };
  return (
    <div className={styles.lenses}>
      <p id={HEADING_ID} className={styles.lensHead}>
        Same jobs, three ways to look at them
      </p>
      <div role="tablist" aria-labelledby={HEADING_ID} className={styles.tiles} onKeyDown={onKey}>
        {VIEWS.map((v) => {
          const on = v === state.view;
          return (
            <a
              key={v}
              ref={(el) => {
                refs.current[v] = el;
              }}
              id={tabId(v)}
              role="tab"
              href={pageHref({ ...state, view: v })}
              aria-selected={on}
              aria-controls={PANEL_ID}
              tabIndex={on ? 0 : -1}
              className={styles.tile}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                onSelect(v);
              }}
            >
              <Miniature view={v} />
              <span className={styles.tileText}>
                <span className={styles.tileName}>
                  {NAMES[v].label}
                  {on ? (
                    <span className={styles.tileNow} aria-hidden="true">
                      Showing
                    </span>
                  ) : null}
                </span>
                <span className={styles.tilePromise}>{NAMES[v].promise}</span>
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
