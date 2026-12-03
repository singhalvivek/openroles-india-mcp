"use client";

import { useEffect, useRef } from "react";
import { BOUNDS, cityPoint, MAP_H, MAP_W, project } from "../../lib/geo.ts";
import { experienceOrLevel, fmtDay, fmtNum, isoOrEmpty, matchLabel, postedOf, skillsOf } from "../../lib/format.ts";
import type { ResultJob } from "../../lib/results.ts";
import type { Option } from "../../lib/search-state.ts";
import styles from "./Map.module.css";

const LATS = [10, 15, 20, 25, 30];
const LONS = [70, 75, 80, 85, 90];

/**
 * Lens 3: cities placed by latitude and longitude on a plain field of dots, each sized by its
 * openings. No country or state outline is drawn: the dots and the cities' positions carry the
 * geography. The drawing is for pointers; the list beside it is the real, keyboard-usable control.
 */
export function MapLens({
  jobs,
  cities,
  counts,
  note,
  city,
  onChoose,
  stale,
}: {
  jobs: ResultJob[];
  cities: Option[];
  counts: Map<string, number>;
  note: string;
  city: string;
  onChoose: (slug: string) => void;
  stale: boolean;
}) {
  const selected = cities.find((c) => c.value === city);
  const ranked = cities
    .map((c) => ({ ...c, n: counts.get(c.label) ?? 0 }))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const max = ranked[0]?.n ?? 1;
  const labelled = new Set(ranked.slice(0, 9).map((c) => c.label));
  if (selected) labelled.add(selected.label);
  const listed = ranked.length ? ranked : cities.map((c) => ({ ...c, n: 0 }));

  // After choosing in the panel, focus moves to the panel's new heading, so keyboard users stay put.
  const head = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (moveFocus.current) {
      moveFocus.current = false;
      head.current?.focus();
    }
  }, [selected?.value]);
  const choose = (slug: string) => {
    moveFocus.current = true;
    onChoose(slug);
  };

  // Draw the biggest first, so small cities stay clickable on top.
  const drawn = [...ranked].reverse();

  return (
    <div className={styles.map} data-mode={selected ? "city" : "all"}>
      <h2 className="vh">Map of openings by city</h2>
      <figure className={styles.chart}>
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className={styles.svg} aria-hidden="true" focusable="false">
          <defs>
            <pattern id="openroles-dotfield" width="15" height="15" patternUnits="userSpaceOnUse">
              <circle cx="7.5" cy="7.5" r="1.15" className={styles.fieldDot} />
            </pattern>
          </defs>
          <rect width={MAP_W} height={MAP_H} fill="url(#openroles-dotfield)" />
          {LATS.map((lat) => {
            const y = project(lat, BOUNDS.lonMin).y;
            return (
              <text key={`lat${lat}`} x={6} y={y + 4} className={styles.grat}>
                {lat}°N
              </text>
            );
          })}
          {LONS.map((lon) => {
            const x = project(BOUNDS.latMin, lon).x;
            return (
              <text key={`lon${lon}`} x={x} y={MAP_H - 8} className={styles.grat} textAnchor="middle">
                {lon}°E
              </text>
            );
          })}
          {drawn.map((c) => {
            const p = cityPoint(c.label);
            if (!p) return null;
            const r = 3.5 + 21 * Math.sqrt(c.n / max);
            const on = selected?.value === c.value;
            return (
              <g key={c.value} className={styles.city} data-on={on || undefined} onClick={() => choose(on ? "" : c.value)}>
                <circle cx={p.x} cy={p.y} r={r} className={styles.dot} />
                {labelled.has(c.label) ? (
                  <text x={p.x + r + 4} y={p.y + 4} className={styles.cityLabel}>
                    {c.label}
                  </text>
                ) : (
                  <title>{`${c.label}: ${c.n}`}</title>
                )}
              </g>
            );
          })}
        </svg>
        <figcaption className={styles.legend}>{note}</figcaption>
      </figure>

      <div className={styles.panel}>
        {selected ? (
          <div className={styles.slide} key={selected.value}>
            <div className={styles.panelHead}>
              <h3 ref={head} tabIndex={-1} className={styles.panelTitle}>
                {selected.label}
              </h3>
              <button type="button" className={styles.back} onClick={() => choose("")}>
                <span aria-hidden="true">← </span>All cities
              </button>
            </div>
            {stale ? (
              <p className={styles.note}>Looking up openings in {selected.label}&hellip;</p>
            ) : jobs.length === 0 ? (
              <p className={styles.note}>No openings here for this search.</p>
            ) : (
              <ol className={styles.jobs}>
                {jobs.map((j) => (
                  <li key={j.id}>
                    <a href={j.url} target="_blank" rel="noopener" className={styles.jobTitle}>
                      {j.title}
                      <span className="vh"> (opens the employer&rsquo;s page in a new tab)</span>
                    </a>
                    <p className={styles.jobMeta}>
                      <strong>{j.company}</strong>
                      {experienceOrLevel(j) ? ` · ${experienceOrLevel(j)}` : ""} · <time dateTime={isoOrEmpty(postedOf(j))}>{fmtDay(postedOf(j))}</time>
                    </p>
                    {j.match ? (
                      <p className={styles.jobWhy}>
                        {matchLabel(j.match)}
                        {j.why?.length ? `: ${j.why.join("; ")}` : ""}
                      </p>
                    ) : skillsOf(j).length ? (
                      <p className={styles.jobWhy}>Skills: {skillsOf(j).join(", ")}</p>
                    ) : null}
                    <a href={j.apply_url} target="_blank" rel="noopener" className={styles.apply}>
                      Apply at {j.company}&rsquo;s own site<span className="vh"> (opens in a new tab)</span>
                      <span aria-hidden="true"> ↗</span>
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <div>
            <div className={styles.panelHead}>
              <h3 ref={head} tabIndex={-1} className={styles.panelTitle}>
                Cities
              </h3>
            </div>
            <p className={styles.note}>Choose a city to see its openings.</p>
            <ol className={styles.cityList}>
              {listed.map((c) => (
                <li key={c.value}>
                  <button type="button" onClick={() => choose(c.value)}>
                    <span>{c.label}</span>
                    {c.n ? (
                      <span className={styles.n}>
                        {fmtNum(c.n)}
                        <span className="vh"> openings</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
