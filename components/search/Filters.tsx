"use client";

import { useEffect, useState } from "react";
import { fmtNum, levelLabel, typeLabel } from "../../lib/format.ts";
import { parseSkills, type FilterOptions, type SearchState } from "../../lib/search-state.ts";
import styles from "./Search.module.css";

const YEARS = Array.from({ length: 16 }, (_, i) => i);

type Patch = Partial<Omit<SearchState, "view">>;

/**
 * The one search form. A plain GET form to "/" underneath, so it works before (or without)
 * JavaScript; in the browser every change updates the results in place.
 */
export function Filters({
  state,
  options,
  onChange,
  onSubmit,
  onClear,
}: {
  state: SearchState;
  options: FilterOptions;
  onChange: (patch: Patch, typing?: boolean) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  // The skills box keeps what is typed ("java, sq") while the search uses the finished names.
  const [skillsText, setSkillsText] = useState(state.skills.join(", "));
  useEffect(() => {
    if (parseSkills(skillsText).join(",") !== state.skills.join(",")) setSkillsText(state.skills.join(", "));
    // Runs only when the search's skills change from outside (Clear, an empty-state suggestion).
  }, [state.skills.join(",")]);

  // Suggestions for the skill being typed, after the ones already given.
  const parts = skillsText.split(",");
  const done = parts.slice(0, -1).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const typing = (parts.at(-1) ?? "").trim().toLowerCase();
  const prefix = done.length ? `${done.join(", ")}, ` : "";
  const suggestions = options.skills.filter((s) => !done.includes(s) && (!typing || s.startsWith(typing))).slice(0, 30);

  const anyFilter = !!(state.q || state.role || state.city || state.years || state.skills.length || state.remote || state.type || state.level);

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
      <div className={`${styles.field} ${styles.words}`}>
        <label htmlFor="f-q" className="label">
          Words
        </label>
        <input
          id="f-q"
          name="q"
          type="search"
          value={state.q}
          onChange={(e) => onChange({ q: e.target.value }, true)}
          placeholder="backend payments, data analyst, ‘react native’"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={200}
        />
      </div>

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
          Separate with commas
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

      <input type="hidden" name="view" value={state.view} />

      <div className={styles.actions}>
        <button type="submit" className="button">
          Search
        </button>
        {anyFilter ? (
          <button type="button" className="button" data-variant="quiet" onClick={onClear}>
            Clear
          </button>
        ) : null}
      </div>
    </form>
  );
}
