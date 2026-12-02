"use client";

import { useRef, type KeyboardEvent } from "react";
import { pageHref, VIEWS, type SearchState, type View } from "../../lib/search-state.ts";
import styles from "./Search.module.css";

const NAMES: Record<View, { label: string; hint: string }> = {
  board: { label: "Departure board", hint: "rows like a station board" },
  gazette: { label: "Gazette", hint: "classified notices" },
  map: { label: "Map", hint: "openings by city" },
};

export const tabId = (v: View) => `lens-tab-${v}`;
export const PANEL_ID = "lens-panel";

/**
 * The three lenses as a tab list (arrow keys, Home, End). Each tab is also a link to the same
 * search in that lens, so the choice works before JavaScript and can be opened in a new tab.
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
    <div role="tablist" aria-label="Show the results as" className={styles.tabs} onKeyDown={onKey}>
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
            className={styles.tab}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              onSelect(v);
            }}
          >
            <span className={styles.tabLabel}>{NAMES[v].label}</span>
            <span className={styles.tabHint}>{NAMES[v].hint}</span>
          </a>
        );
      })}
    </div>
  );
}
