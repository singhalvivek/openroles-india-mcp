"use client";

import { useEffect, useState, type RefObject } from "react";
import { fmtNum, levelLabel, typeLabel } from "../../lib/format.ts";
import { parseSkills, type FilterOptions, type SearchState } from "../../lib/search-state.ts";
import type { Chip, Fields, Vocabulary } from "../../lib/understand.ts";
import { Ask } from "./Ask.tsx";
import styles from "./Search.module.css";

const YEARS = Array.from({ length: 16 }, (_, i) => i);

type Patch = Partial<Omit<SearchState, "view">>;

/** How many of the precise filters a search sets. */
export const preciseCount = (s: SearchState) => [s.role, s.city, s.years, s.skills.length, s.remote, s.type, s.level].filter(Boolean).length;

/**
 * The one search form: the sentence box (Ask.tsx) and, closed until wanted, the precise filters.
 * A plain GET form to "/" underneath, so it works before (or without) JavaScript; in the browser
 * every change updates the results in place, and a filter changed here is written into the
 * sentence too.
 */
export function Filters({
  state,
  text,
  options,
  vocab,
  inputRef,
  moreOpen,
  onType,
  onChange,
  onDrop,
  onPick,
  onSubmit,
  onClear,
}: {
  state: SearchState;
  text: string;
  options: FilterOptions;
  vocab: Vocabulary;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Open the precise filters at first (the page was opened with one of them set). */
  moreOpen: boolean;
  onType: (text: string) => void;
  onChange: (patch: Patch, typing?: boolean) => void;
  onDrop: (chip: Chip) => void;
  onPick: (text: string, fields: Fields) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(moreOpen);

  // The skills box keeps what is typed ("java, sq") while the search uses the finished names.
  const [skillsText, setSkillsText] = useState(state.skills.join(", "));
  useEffect(() => {
    if (parseSkills(skillsText).join(",") !== state.skills.join(",")) setSkillsText(state.skills.join(", "));
    // Runs only when the search's skills change from outside (the sentence, a chip, Start over).
  }, [state.skills.join(",")]);

  // Suggestions for the skill being typed, after the ones already given.
  const parts = skillsText.split(",");
  const done = parts.slice(0, -1).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const typing = (parts.at(-1) ?? "").trim().toLowerCase();
  const prefix = done.length ? `${done.join(", ")}, ` : "";
  const suggestions = options.skills.filter((s) => !done.includes(s) && (!typing || s.startsWith(typing))).slice(0, 30);

  const set = preciseCount(state);

  return (
    <form
      role="search"
      aria-label="Search jobs"
      action="/"
      method="get"
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Ask state={state} text={text} options={options} vocab={vocab} inputRef={inputRef} onType={onType} onDrop={onDrop} onPick={onPick} onClear={onClear} />

      <details className={styles.more} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className={styles.moreSummary}>
          <span className={styles.moreMark} aria-hidden="true" />
          More filters
          {set ? <span className={styles.moreCount}>{set} set</span> : null}
        </summary>
        <div className={styles.precise}>
          <div className={styles.field}>
            <label htmlFor="f-role" className="label">
              Role
            </label>
            <select id="f-role" name="role" value={state.role} onChange={(e) => onChange({ role: e.target.value })}>
              <option value="">Any role</option>
              {options.roles.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                  {r.count ? ` (${fmtNum(r.count)})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="f-city" className="label">
              City
            </label>
            <select id="f-city" name="city" value={state.city} onChange={(e) => onChange({ city: e.target.value })}>
              <option value="">Anywhere in India</option>
              {options.cities.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                  {c.count ? ` (${fmtNum(c.count)})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="f-years" className="label">
              Your experience
            </label>
            <select id="f-years" name="years" value={state.years} onChange={(e) => onChange({ years: e.target.value })} aria-describedby="f-years-hint">
              <option value="">Any</option>
              {YEARS.map((y) => (
                <option key={y} value={String(y)}>
                  {y === 0 ? "Fresher (0 years)" : y === 1 ? "1 year" : `${y} years`}
                </option>
              ))}
            </select>
            <p id="f-years-hint" className={styles.hint}>
              Jobs asking for up to this many years
            </p>
          </div>

          <div className={styles.field}>
            <label htmlFor="f-skills" className="label">
              Skills
            </label>
            <input
              id="f-skills"
              name="skills"
              type="text"
              list="f-skills-list"
              value={skillsText}
              onChange={(e) => {
                setSkillsText(e.target.value);
                const next = parseSkills(e.target.value);
                if (next.join(",") !== state.skills.join(",")) onChange({ skills: next }, true);
              }}
              placeholder="java, sql"
              autoComplete="off"
              aria-describedby="f-skills-hint"
            />
            <datalist id="f-skills-list">
              {suggestions.map((s) => (
                <option key={s} value={`${prefix}${s}`} />
              ))}
            </datalist>
            <p id="f-skills-hint" className={styles.hint}>
              Separate with commas; any of them
            </p>
          </div>

          <div className={styles.field}>
            <label htmlFor="f-type" className="label">
              Employment
            </label>
            <select id="f-type" name="type" value={state.type} onChange={(e) => onChange({ type: e.target.value })}>
              <option value="">Any</option>
              {options.types.map((t) => (
                <option key={t} value={t}>
                  {typeLabel(t)}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="f-level" className="label">
              Level
            </label>
            <select id="f-level" name="level" value={state.level} onChange={(e) => onChange({ level: e.target.value })}>
              <option value="">Any</option>
              {options.levels.map((l) => (
                <option key={l} value={l}>
                  {levelLabel(l)}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.check}>
            <input id="f-remote" name="remote" type="checkbox" value="1" checked={state.remote} onChange={(e) => onChange({ remote: e.target.checked })} />
            <label htmlFor="f-remote">Remote only</label>
          </div>

          <div className={styles.actions}>
            <button type="submit" className="button">
              Search
            </button>
          </div>
        </div>
      </details>

      {/* Without JavaScript: the sentence as shown (an unchanged sentence leaves the filters to decide), its words, the view. */}
      <input type="hidden" name="said" value={text} />
      <input type="hidden" name="q" value={state.q} />
      <input type="hidden" name="view" value={state.view} />
    </form>
  );
}
