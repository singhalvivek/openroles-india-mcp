"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  BOUNDS,
  calloutSpot,
  GRID_LATS,
  GRID_LONS,
  LABEL_MAX,
  LABEL_SIZE,
  layoutMap,
  MAP_H,
  MAP_W,
  project,
  SMALL_LABEL_MAX,
  SMALL_LABEL_SIZE,
  type LabelSpot,
  type MapCity,
} from "../../lib/geo.ts";
import { experienceOrLevel, fmtDay, fmtNum, isoOrEmpty, matchLabel, plural, postedOf, skillsOf } from "../../lib/format.ts";
import type { ResultJob } from "../../lib/results.ts";
import type { Option } from "../../lib/search-state.ts";
import styles from "./Map.module.css";

/** A city's name and count on the map, as one text (with the count in a quieter tone). */
function Named({ spot, name, n, className }: { spot: LabelSpot; name: string; n: number | null; className?: string }) {
  return (
    <text x={spot.x} y={spot.y} textAnchor={spot.anchor} className={className}>
      {name}
      {n ? (
        <tspan className={styles.labelN} dx={5}>
          {fmtNum(n)}
        </tspan>
      ) : null}
    </text>
  );
}

/**
 * The city in hand (pointed at on the map, or hovered or focused in the list), named with its count
 * on a paper tab drawn over everything else. The tab is sized to the text once it is drawn.
 */
function Callout({ spot, name, n }: { spot: LabelSpot; name: string; n: number }) {
  const text = useRef<SVGTextElement>(null);
  const tab = useRef<SVGRectElement>(null);
  useLayoutEffect(() => {
    const t = text.current;
    const r = tab.current;
    if (!t || !r) return;
    let b: DOMRect;
    try {
      b = t.getBBox();
    } catch {
      return; // not drawn (a hidden map)
    }
    r.setAttribute("x", String(b.x - 6));
    r.setAttribute("y", String(b.y - 3));
    r.setAttribute("width", String(b.width + 12));
    r.setAttribute("height", String(b.height + 6));
  });
  return (
    <g className={styles.callout}>
      <rect ref={tab} rx={2} />
      <text ref={text} x={spot.x} y={spot.y} textAnchor={spot.anchor} className={styles.calloutText}>
        {name}
        <tspan className={styles.labelN} dx={5}>
          {fmtNum(n)}
        </tspan>
      </text>
    </g>
  );
}

/**
 * One set of names on the map: the resting labels with their leader lines, and the callout for the
 * city in hand. The map carries two sets, for a full-size map and a phone's, and shows one.
 */
function Labels({ placed, chosen, hot, size, className }: { placed: MapCity[]; chosen: string | undefined; hot: MapCity | undefined; size: number; className?: string }) {
  const hotSpot = hot ? (placed.find((c) => c.name === hot.name)?.label ?? calloutSpot(hot, `${hot.name} ${fmtNum(hot.n)}`, size)) : null;
  return (
    <g className={className}>
      {placed.map((c) =>
        c.label?.leader ? (
          <line
            key={`leader-${c.name}`}
            x1={c.label.leader[0]}
            y1={c.label.leader[1]}
            x2={c.label.leader[2]}
            y2={c.label.leader[3]}
            className={styles.leader}
            data-on={c.name === chosen || undefined}
          />
        ) : null,
      )}
      {placed.map((c) =>
        c.label && c.name !== hot?.name ? (
          <Named
            key={`label-${c.name}`}
            spot={c.label}
            name={c.name}
            n={c.name === chosen ? c.n : null}
            className={c.name === chosen ? `${styles.cityLabel} ${styles.chosenLabel}` : styles.cityLabel}
          />
        ) : null,
      )}
      {hot && hotSpot ? <Callout spot={hotSpot} name={hot.name} n={hot.n} /> : null}
    </g>
  );
}

/**
 * Lens 3: cities placed by latitude and longitude on a plain field of dots, each dot's area
 * following its openings. No country or state outline is drawn: the dots and the cities' positions
 * carry the geography. Crowded dots (Delhi's, Mumbai's) are eased apart; the biggest cities are
 * named where a name fits, the others when pointed at. The drawing is for pointers; the list beside
 * it is the real, keyboard-usable control, and the city in hand in the list lights up on the map.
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
  const listed = ranked.length ? ranked : cities.map((c) => ({ ...c, n: 0 }));
  const slugOf = new Map(cities.map((c) => [c.label, c.value]));
  const selectedN = selected ? (counts.get(selected.label) ?? 0) : 0;

  // The city in hand: pointed at on the map, or hovered or focused in the list.
  const [hot, setHot] = useState<string | null>(null);
  const cool = (name: string) => setHot((h) => (h === name ? null : h));

  const rankKey = ranked.map((c) => `${c.label}:${c.n}`).join("|");
  const [placed, placedSmall] = useMemo(() => {
    const items = (most: number) => {
      const out = ranked.map((c, i) => ({ name: c.label, n: c.n, label: i < most ? c.label : null }));
      if (selected) {
        // The chosen city is named first, with its count, and drawn even when it has no openings here.
        const at = out.findIndex((it) => it.name === selected.label);
        const n = at >= 0 ? out[at]!.n : 0;
        if (at >= 0) out.splice(at, 1);
        out.unshift({ name: selected.label, n, label: n ? `${selected.label} ${fmtNum(n)}` : selected.label });
      }
      return out;
    };
    // The dots land in the same places in both; only the names differ.
    return [layoutMap(items(LABEL_MAX), max, LABEL_SIZE), layoutMap(items(SMALL_LABEL_MAX), max, SMALL_LABEL_SIZE)] as const;
    // ranked is rebuilt on every render; rankKey changes when its contents do.
  }, [rankKey, selected?.label, max]);
  const byName = new Map(placed.map((c) => [c.name, c]));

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
    setHot(null);
    onChoose(slug);
  };

  // Biggest first, so the small dots stay on top and can be pointed at.
  const drawn = [...placed].sort((a, b) => b.r - a.r);
  const hotCity: MapCity | undefined = hot && hot !== selected?.label ? byName.get(hot) : undefined;

  return (
    <div className={styles.map} data-mode={selected ? "city" : "all"}>
      <h2 className="vh">Map of openings by city</h2>
      <figure className={styles.chart}>
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className={styles.svg} aria-hidden="true" focusable="false">
          <defs>
            <pattern id="openroles-dotfield" width="15" height="15" patternUnits="userSpaceOnUse">
              <circle cx="7.5" cy="7.5" r="1.1" className={styles.fieldDot} />
            </pattern>
          </defs>
          <rect width={MAP_W} height={MAP_H} fill="url(#openroles-dotfield)" />
          {GRID_LATS.map((lat) => {
            const y = project(lat, BOUNDS.lonMin).y;
            return (
              <text key={`lat${lat}`} x={6} y={y + 4} className={styles.grat}>
                {lat}°N
              </text>
            );
          })}
          {GRID_LONS.map((lon) => {
            const x = project(BOUNDS.latMin, lon).x;
            return (
              <text key={`lon${lon}`} x={x} y={MAP_H - 8} className={styles.grat} textAnchor="middle">
                {lon}°E
              </text>
            );
          })}


          {drawn.map((c) => {
            const on = c.name === selected?.label;
            const slug = slugOf.get(c.name) ?? "";
            return (
              <g
                key={c.name}
                className={styles.city}
                data-on={on || undefined}
                data-hot={hot === c.name || undefined}
                onClick={() => choose(on ? "" : slug)}
                onMouseEnter={() => setHot(c.name)}
                onMouseLeave={() => cool(c.name)}
              >
                <circle cx={c.x} cy={c.y} r={c.r + 6} className={styles.hit} />
                {on ? <circle cx={c.x} cy={c.y} r={c.r + 5} className={styles.ring} /> : null}
                <circle cx={c.x} cy={c.y} r={c.r} className={styles.dot} />
              </g>
            );
          })}

          <Labels placed={placed} chosen={selected?.label} hot={hotCity} size={LABEL_SIZE} className={styles.labels} />
          <Labels placed={placedSmall} chosen={selected?.label} hot={hotCity} size={SMALL_LABEL_SIZE} className={styles.labelsSmall} />
        </svg>
        <figcaption className={styles.legend}>{note}</figcaption>
      </figure>

      <div className={styles.panel}>
        {selected ? (
          <div className={styles.slide} key={selected.value}>
            <div className={styles.panelHead}>
              <h3 ref={head} tabIndex={-1} className={styles.panelTitle}>
                {selected.label}
                {selectedN ? (
                  <>
                    {" "}
                    <span className={styles.panelCount}>{plural(selectedN, "opening")}</span>
                  </>
                ) : null}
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
                  <button
                    type="button"
                    onClick={() => choose(c.value)}
                    onMouseEnter={() => setHot(c.label)}
                    onMouseLeave={() => cool(c.label)}
                    onFocus={() => setHot(c.label)}
                    onBlur={() => cool(c.label)}
                    data-hot={hot === c.label || undefined}
                    style={{ "--share": c.n / max } as CSSProperties}
                  >
                    <span className={styles.cityName}>{c.label}</span>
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
