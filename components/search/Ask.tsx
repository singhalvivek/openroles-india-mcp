"use client";

import { useMemo, type MouseEvent, type RefObject } from "react";
import { EMPTY_STATE, pageHref, type FilterOptions, type SearchState } from "../../lib/search-state.ts";
import { chipsFor, pickExamples, type Chip, type Fields, type Vocabulary } from "../../lib/understand.ts";
import styles from "./Search.module.css";

/** A plain click: the page handles it; a click to open in a new tab or window goes to the link. */
const plainClick = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);

/**
 * The one search box: a sentence, then how it was read (each part a chip that takes it out), then
 * searches to try. Inside the search form (Filters.tsx), so without JavaScript the sentence is sent
 * as `ask` and a chip's × as `drop` (lib/search-state.ts parseState).
 */
export function Ask({
  state,
  text,
  options,
  vocab,
  inputRef,
  onType,
  onDrop,
  onPick,
  onClear,
}: {
  state: SearchState;
  text: string;
  options: FilterOptions;
  vocab: Vocabulary;
  inputRef: RefObject<HTMLInputElement | null>;
  onType: (text: string) => void;
  onDrop: (chip: Chip) => void;
  onPick: (text: string, fields: Fields) => void;
  onClear: () => void;
}) {
  const chips = chipsFor(state, vocab);
  const examples = useMemo(() => pickExamples(options), [options]);

  return (
    <div>
      <label htmlFor="ask" className={styles.askLabel}>
        What kind of job, and where?
      </label>
      <div className={styles.askRow}>
        <input
          ref={inputRef}
          id="ask"
          name="ask"
          type="search"
          className={styles.askInput}
          value={text}
          onChange={(e) => onType(e.target.value)}
          placeholder="backend in Pune, 3 years"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={300}
          aria-describedby="ask-help"
        />
        <button type="submit" className={styles.askGo}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
            <path d="M15 15l6 6" stroke="currentColor" strokeWidth="2.5" />
          </svg>
          <span className={styles.askGoText}>Search</span>
        </button>
      </div>
      <p id="ask-help" className={styles.askHelp}>
        Ask the way you would ask a person: a role, a city, your years of experience, skills. Anything else is searched as words.
      </p>

      {chips.length ? (
        <div className={styles.row}>
          <p id="ask-read" className={styles.rowLabel}>
            Understood as
          </p>
          <ul className={styles.rowList} aria-labelledby="ask-read">
            {chips.map((c) => (
              <li key={`${c.field}:${c.value}`}>
                {/* A submit button, so the × works without JavaScript too (drop=…). */}
                <button
                  type="submit"
                  name="drop"
                  value={c.field === "skills" ? `skills:${c.value}` : c.field}
                  className={styles.part}
                  onClick={(e) => {
                    e.preventDefault();
                    onDrop(c);
                  }}
                >
                  <span className="vh">Remove </span>
                  {c.kind === "words" || c.kind === "skill" ? <span className={styles.partKind}>{c.kind}: </span> : <span className="vh">{c.kind}: </span>}
                  <span className={styles.partLabel}>{c.label}</span>
                  <span className={styles.partX} aria-hidden="true">
                    ×
                  </span>
                </button>
              </li>
            ))}
            <li>
              <a
                href={pageHref({ ...EMPTY_STATE, view: state.view })}
                className={styles.startOver}
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  onClear();
                }}
              >
                Start over
              </a>
            </li>
          </ul>
        </div>
      ) : null}

      {examples.length ? (
        <div className={styles.row}>
          <p id="ask-try" className={styles.rowLabel}>
            Try
          </p>
          <ul className={`${styles.rowList} ${styles.examples}`} aria-labelledby="ask-try">
            {examples.map((x) => (
              <li key={x.text}>
                <a
                  href={pageHref({ ...EMPTY_STATE, ...x.fields, view: state.view })}
                  className={styles.example}
                  onClick={(e) => {
                    if (!plainClick(e)) return;
                    e.preventDefault();
                    onPick(x.text, x.fields);
                  }}
                >
                  {x.text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
