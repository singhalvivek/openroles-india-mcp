"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fmtNum, plural } from "../../lib/format.ts";
import { fromSearch, type Notice, type Results } from "../../lib/results.ts";
import { apiParams, EMPTY_STATE, feedHref, filterKey, hasFilters, pageHref, type FilterOptions, type SearchState, type View } from "../../lib/search-state.ts";
import { compose, rewrite, understand, vocabulary, withoutChip, type Chip, type Fields } from "../../lib/understand.ts";
import type { SearchResult } from "../../src/search.ts";
import { BoardLens } from "./BoardLens.tsx";
import { Filters } from "./Filters.tsx";
import { GazetteLens } from "./GazetteLens.tsx";
import { LensTabs, PANEL_ID, tabId } from "./LensTabs.tsx";
import { MapLens } from "./MapLens.tsx";
import styles from "./Search.module.css";

// Long enough that a sentence typed at a normal pace is one search, not several: the limit is 10 a minute.
const TYPING_DELAY_MS = 800;

export interface SearchAppProps {
  initialState: SearchState;
  initialResults: Results;
  /** Set when the first render could not run the search as asked (rate limit, index down). */
  initialNotice: Notice | null;
  options: FilterOptions;
  /** Counts cover open jobs posted in this many days (src/site.ts LISTED_DAYS). */
  listedDays: number;
  lastRefresh: string | null;
  totals: { open: number; companies: number } | null;
  /**
   * Open as a front page: with no search and no view chosen in the URL, the three views one after
   * another, each with its own slice of the newest jobs, so a first visit sees all three.
   */
  frontPage?: boolean;
}

/** The server's own words for a refusal ({ error } from the search, { message } from this site), as a sentence. */
const messageOf = (body: unknown): string | null => {
  if (!body || typeof body !== "object") return null;
  const b = body as { message?: unknown; error?: unknown };
  const m =
    typeof b.message === "string"
      ? b.message
      : typeof b.error === "string"
        ? b.error
        : b.error && typeof b.error === "object" && typeof (b.error as { message?: unknown }).message === "string"
          ? (b.error as { message: string }).message
          : null;
  return m ? `${m.charAt(0).toUpperCase()}${m.slice(1).replace(/\.?$/, ".")}` : null;
};
const retryAfterOf = (res: Response, body: unknown) => {
  const h = Number(res.headers.get("retry-after"));
  const b = Number((body as { retry_after_seconds?: unknown } | null)?.retry_after_seconds);
  const s = Number.isFinite(h) && h > 0 ? h : Number.isFinite(b) && b > 0 ? b : 30;
  return Math.min(Math.ceil(s), 24 * 3600);
};

/** Openings per city in a set of results, for the map: each job counts once in each of its cities. */
function cityCounts(r: Results) {
  const m = new Map<string, number>();
  for (const j of r.jobs) for (const c of new Set(j.cities)) m.set(c, (m.get(c) ?? 0) + 1);
  for (const s of r.similar) if (!m.has(s.city)) m.set(s.city, s.openings);
  return m;
}

const fieldsOf = ({ view: _view, ...f }: SearchState): Fields => f;

/**
 * The home page's search: one box read as a sentence (lib/understand.ts), the precise filters
 * behind "More filters", three lenses over the same results, everything in the URL. Results come
 * from GET /api/search (debounced, stale requests aborted, answers kept for the visit so going
 * back costs nothing against the limit).
 *
 * The URL holds the search's fields, never the sentence: the sentence is written from them when
 * the page opens (compose) and edited when a filter, a chip or the map changes them (rewrite), so
 * the box always says what is searched.
 */
export function SearchApp({ initialState, initialResults, initialNotice, options, listedDays, lastRefresh, totals, frontPage = false }: SearchAppProps) {
  const vocab = useMemo(() => vocabulary(options), [options]);
  const [state, setState] = useState(initialState);
  // Whether the visitor picked a view; until then a page with no search is the front page.
  const [chosen, setChosen] = useState(!frontPage);
  const [text, setText] = useState(() => compose(fieldsOf(initialState), vocab));
  const inputRef = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState(initialResults);
  // The search the shown results answer; differs from the state's while a search is pending.
  const [shownKey, setShownKey] = useState(initialNotice ? "" : filterKey(initialState));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(initialNotice);

  const cache = useRef(new Map<string, Results>(initialNotice ? [] : [[filterKey(initialState), initialResults]]));
  const inflight = useRef<{ key: string; ac: AbortController } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(state);
  const shownKeyRef = useRef(shownKey);
  const typingRef = useRef(false);
  const noticeRef = useRef(notice);
  useEffect(() => {
    latest.current = state;
    shownKeyRef.current = shownKey;
    noticeRef.current = notice;
  });

  const cityName = useCallback((slug: string) => options.cities.find((c) => c.value === slug)?.label, [options.cities]);

  // Every request counts against the visitor's limit, so none is sent twice: a search already on
  // its way is left to finish, and one answered before comes from memory.
  const run = useCallback(
    async (s: SearchState) => {
      window.clearTimeout(timer.current);
      const key = filterKey(s);
      if (inflight.current?.key === key) return;
      const hit = cache.current.get(key);
      inflight.current?.ac.abort();
      if (hit) {
        inflight.current = null;
        setResults(hit);
        setShownKey(key);
        setBusy(false);
        setNotice(null);
        return;
      }
      const ac = new AbortController();
      inflight.current = { key, ac };
      setBusy(true);
      try {
        const res = await fetch(`/api/search?${apiParams(s, cityName(s.city)).toString()}`, { signal: ac.signal, headers: { accept: "application/json" } });
        const body: unknown = await res.json().catch(() => null);
        if (ac.signal.aborted) return;
        if (res.ok && body && Array.isArray((body as SearchResult).jobs)) {
          const r = fromSearch(body as SearchResult);
          cache.current.set(key, r);
          setResults(r);
          setShownKey(key);
          setNotice(null);
        } else if (res.status === 429) {
          setNotice({ kind: "limited", seconds: retryAfterOf(res, body), fallback: true });
        } else {
          setNotice({ kind: "unavailable", text: messageOf(body) ?? "The search is not answering just now.", fallback: true });
        }
      } catch {
        if (ac.signal.aborted) return;
        setNotice({ kind: "offline", text: "The search could not be reached. Check the connection and try again." });
      } finally {
        if (inflight.current?.ac === ac) {
          inflight.current = null;
          setBusy(false);
        }
      }
    },
    [cityName],
  );

  // Search when the filters change: at once for a choice, after a pause for typing.
  const key = filterKey(state);
  useEffect(() => {
    if (key === shownKeyRef.current) {
      inflight.current?.ac.abort();
      inflight.current = null;
      setBusy(false);
      return;
    }
    if (noticeRef.current?.kind === "limited" && noticeRef.current.seconds > 0) return;
    const wait = typingRef.current ? TYPING_DELAY_MS : 0;
    typingRef.current = false;
    timer.current = window.setTimeout(() => void run(latest.current), wait);
    return () => window.clearTimeout(timer.current);
  }, [key, run]);

  // "Too many searches": count down, then run the search that was waiting.
  useEffect(() => {
    if (notice?.kind !== "limited") return;
    if (notice.seconds <= 0) {
      setNotice(null);
      if (filterKey(latest.current) !== shownKeyRef.current) void run(latest.current);
      return;
    }
    const t = window.setTimeout(() => setNotice((n) => (n?.kind === "limited" ? { ...n, seconds: n.seconds - 1 } : n)), 1000);
    return () => window.clearTimeout(t);
  }, [notice, run]);

  // The URL always says what is on screen.
  useEffect(() => {
    const href = pageHref(state);
    if (href !== window.location.pathname + window.location.search) window.history.replaceState(null, "", href);
  }, [state]);

  useEffect(() => () => inflight.current?.ac.abort(), []);

  // Typed in the box: the sentence decides every field.
  const type = (t: string) => {
    typingRef.current = true;
    setText(t);
    const f = understand(t, vocab).fields;
    setState((s) => ({ ...f, view: s.view }));
  };
  // Changed anywhere else (a filter, a chip, the map, the empty state): the sentence follows.
  const change = (patch: Partial<Fields>, typing = false) => {
    typingRef.current = typing;
    const next = { ...state, ...patch };
    setState(next);
    setText(rewrite(text, fieldsOf(state), fieldsOf(next), vocab));
  };
  const drop = (c: Chip) => {
    change(withoutChip(fieldsOf(state), c));
    inputRef.current?.focus();
  };
  const pick = (t: string, f: Fields) => {
    typingRef.current = false;
    setText(t);
    setState((s) => ({ ...f, view: s.view }));
  };
  const setView = (view: View) => {
    setChosen(true);
    setState((s) => ({ ...s, view }));
  };
  const panelRef = useRef<HTMLDivElement>(null);
  /** From the front page into one view, at the top of it. */
  const openView = (view: View) => {
    setView(view);
    window.requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "start" }));
  };
  const submit = () => {
    typingRef.current = false;
    if (noticeRef.current?.kind !== "limited") void run(latest.current);
  };
  const clear = () => {
    typingRef.current = false;
    setText("");
    setState((s) => ({ ...EMPTY_STATE, view: s.view }));
    inputRef.current?.focus();
  };
  const retry = () => {
    setNotice(null);
    void run(latest.current);
  };

  const stale = key !== shownKey;
  const jobs = results.jobs;

  // The map's dot sizes: the whole index with no filters; with filters, the matches' own cities;
  // once a city is chosen, the sizes from before the choice stay, so the other dots do not vanish.
  const baseline = useMemo(() => new Map(options.cities.filter((c) => c.count).map((c) => [c.label, c.count!])), [options.cities]);
  const cityFree = { ...state, city: "" };
  const shownNote = (r: Results) =>
    `Dot size: openings in each city among the ${r.kind === "search" ? `best ${fmtNum(r.jobs.length)} matches` : `newest ${fmtNum(r.jobs.length)} jobs`}.`;
  const mapNow = useMemo(() => {
    if (!hasFilters(cityFree)) return baseline.size ? { counts: baseline, note: "Dot size: open jobs in each city, across the whole index." } : null;
    if (!state.city && !stale) return { counts: cityCounts(results), note: shownNote(results) };
    return null;
  }, [filterKey(cityFree), state.city, results, stale, baseline]);
  const mapKept = useRef(mapNow);
  useEffect(() => {
    if (mapNow) mapKept.current = mapNow;
  }, [mapNow]);
  const map = mapNow ?? mapKept.current ?? { counts: cityCounts(results), note: shownNote(results) };

  // What is on screen, said plainly: how many match, how many are shown, which ones.
  const filtered = hasFilters(state);
  const front = !filtered && !chosen && !busy && jobs.length > 0;
  const summary = ((): ReactNode => {
    if (busy) return "Searching…";
    if (stale && notice) return "Showing the earlier results.";
    if (jobs.length === 0) return filtered ? "No open jobs match all of that." : "No jobs to show just now.";
    const shown = <strong>{fmtNum(jobs.length)}</strong>;
    const recent = `posted in the last ${listedDays} days`;
    const match = results.total === 1 ? "matches" : "match";
    if (results.kind === "search" && filtered) {
      const strong = results.strong != null ? `, ${fmtNum(Math.min(results.strong, jobs.length))} of them strong matches` : "";
      return (
        <>
          <strong>{plural(results.total, "job")}</strong> {match}. Showing the best {shown}
          {strong}.
        </>
      );
    }
    if (front)
      return (
        <>
          <strong>{plural(results.total, "open job")}</strong> {recent}, three ways to look at them. Scroll through, or search above.
        </>
      );
    if (!filtered)
      return (
        <>
          Showing the newest {shown} of <strong>{plural(results.total, "open job")}</strong> {recent}.
        </>
      );
    return (
      <>
        <strong>{plural(results.total, "open job")}</strong> {match}, {recent}. Showing the newest {shown}.
      </>
    );
  })();

  return (
    <section className={styles.search} aria-label="Job search">
      <Filters
        state={state}
        text={text}
        options={options}
        vocab={vocab}
        inputRef={inputRef}
        moreOpen={false}
        onType={type}
        onChange={change}
        onDrop={drop}
        onPick={pick}
        onSubmit={submit}
        onClear={clear}
      />

      <p role="status" className={styles.status}>
        {notice?.kind === "limited" ? (
          <>
            <strong>Too many searches.</strong>{" "}
            {/* The countdown is shown, not announced each second; the static line below is read once. */}
            <span aria-hidden="true">Try again in {notice.seconds} s.</span>
            <span className="vh">The search runs again by itself when the wait is over.</span>
          </>
        ) : (
          summary
        )}
      </p>
      {filtered && !busy && jobs.length > 0 ? (
        <p className={styles.follow}>
          <a href={feedHref(state, cityName(state.city))} type="application/rss+xml">
            Follow this search
          </a>{" "}
          in a feed reader: new jobs show up there, with no account.
        </p>
      ) : null}

      {notice && notice.kind !== "limited" ? (
        <div className={styles.notice} role="alert">
          <p>{notice.text}</p>
          <button type="button" className="button" data-variant="quiet" onClick={retry}>
            Try again
          </button>
        </div>
      ) : null}
      {results.notes.length ? (
        <ul className={styles.notes}>
          {results.notes.map((n) => (
            <li key={n}>{n.charAt(0).toUpperCase() + n.slice(1)}.</li>
          ))}
        </ul>
      ) : null}

      {front ? (
        <FrontPage
          jobs={jobs}
          total={results.total}
          options={options}
          baseline={baseline}
          lastRefresh={lastRefresh}
          totals={totals}
          onOpen={openView}
          onCity={(city) => {
            change({ city });
            openView("map");
          }}
        />
      ) : (
        <>
      <LensTabs state={state} onSelect={setView} />

      <div ref={panelRef} id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(state.view)} className={styles.panel} tabIndex={-1}>
        {jobs.length === 0 && !busy ? (
          <Empty state={state} results={results} options={options} onChange={change} />
        ) : state.view === "board" ? (
          <BoardLens jobs={jobs} lastRefresh={lastRefresh} busy={busy} />
        ) : state.view === "gazette" ? (
          <GazetteLens jobs={jobs} lastRefresh={lastRefresh} open={totals?.open ?? null} companies={totals?.companies ?? null} searching={busy} />
        ) : (
          <MapLens jobs={jobs} cities={options.cities} counts={map.counts} note={map.note} city={state.city} onChoose={(city) => change({ city })} stale={stale} />
        )}
      </div>
        </>
      )}
    </section>
  );
}

const FRONT_BOARD = 8;
const FRONT_GAZETTE = 12;

/**
 * The front page: the same index three ways, one after another, each with its own slice so nothing
 * shows twice. The board has the newest jobs, the gazette the ones after them, the map every city.
 * Each ends with the way into that view in full.
 */
function FrontPage({
  jobs,
  total,
  options,
  baseline,
  lastRefresh,
  totals,
  onOpen,
  onCity,
}: {
  jobs: Results["jobs"];
  total: number;
  options: FilterOptions;
  baseline: Map<string, number>;
  lastRefresh: string | null;
  totals: { open: number; companies: number } | null;
  onOpen: (v: View) => void;
  onCity: (city: string) => void;
}) {
  const board = jobs.slice(0, FRONT_BOARD);
  const gazette = jobs.slice(FRONT_BOARD, FRONT_BOARD + FRONT_GAZETTE);
  const parts: { view: View; title: string; promise: string; body: ReactNode; more: string }[] = [
    {
      view: "board",
      title: "Departure board",
      promise: "The newest jobs, arriving like trains at a station.",
      body: <BoardLens jobs={board} lastRefresh={lastRefresh} busy={false} />,
      more: `See the newest ${fmtNum(jobs.length)} on the board`,
    },
    {
      view: "gazette",
      title: "The Gazette",
      promise: "Classified ads to skim over chai, the next ones in from the board.",
      body: gazette.length ? (
        <GazetteLens jobs={gazette} lastRefresh={lastRefresh} open={totals?.open ?? null} companies={totals?.companies ?? null} searching={false} />
      ) : null,
      more: "Read them all in the Gazette",
    },
    {
      view: "map",
      title: "Map",
      promise: `Where the ${fmtNum(total)} jobs are. Pick a city to see its jobs.`,
      body: (
        <MapLens
          jobs={jobs}
          cities={options.cities}
          counts={baseline}
          note="Dot size: open jobs in each city, across the whole index."
          city=""
          onChoose={onCity}
          stale={false}
        />
      ),
      more: "Open the map on its own",
    },
  ];
  return (
    <div className={styles.front}>
      {parts.map((p, i) =>
        p.body ? (
          <section key={p.view} className={styles.frontPart} aria-labelledby={`front-${p.view}`}>
            <header className={styles.frontHead}>
              <span className={styles.frontNo} aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3 id={`front-${p.view}`} className={styles.frontTitle}>
                  {p.title}
                </h3>
                <p className={styles.frontPromise}>{p.promise}</p>
              </div>
            </header>
            {p.body}
            <p className={styles.frontMore}>
              <a
                href={pageHref({ ...EMPTY_STATE, view: p.view })}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  onOpen(p.view);
                }}
              >
                {p.more} <span aria-hidden="true">→</span>
              </a>
            </p>
          </section>
        ) : null,
      )}
    </div>
  );
}

/** Nothing matched: say so, and offer the nearest ways out. */
function Empty({ state, results, options, onChange }: { state: SearchState; results: Results; options: FilterOptions; onChange: (p: Partial<Fields>) => void }) {
  const drops: { label: string; patch: Partial<SearchState> }[] = [];
  if (state.q) drops.push({ label: `the words “${state.q}”`, patch: { q: "" } });
  if (state.skills.length) drops.push({ label: `skills: ${state.skills.join(", ")}`, patch: { skills: [] } });
  if (state.years) drops.push({ label: `${state.years} years’ experience`, patch: { years: "" } });
  if (state.role) drops.push({ label: `role: ${options.roles.find((r) => r.value === state.role)?.label ?? state.role}`, patch: { role: "" } });
  if (state.city) drops.push({ label: `city: ${options.cities.find((c) => c.value === state.city)?.label ?? state.city}`, patch: { city: "" } });
  if (state.remote) drops.push({ label: "remote only", patch: { remote: false } });
  if (state.type) drops.push({ label: `employment: ${state.type}`, patch: { type: "" } });
  if (state.level) drops.push({ label: `level: ${state.level}`, patch: { level: "" } });
  const slugOf = (name: string) => options.cities.find((c) => c.label === name)?.value;

  return (
    <div className={styles.empty}>
      <h2>{hasFilters(state) ? "No open jobs match all of that" : "Nothing to show yet"}</h2>
      {hasFilters(state) ? (
        <p>
          The index holds only jobs that employers list on their own careers boards right now, so a narrow search can come back empty. Try
          dropping one filter.
        </p>
      ) : (
        <p>The index could not be read just now, or it is empty. Jobs come back with the next refresh, every 2 hours.</p>
      )}
      {results.similar.length ? (
        <>
          <p>The same search finds strong matches in:</p>
          <ul className={styles.chips}>
            {results.similar.map((s) => {
              const slug = slugOf(s.city);
              return slug ? (
                <li key={s.city}>
                  <button type="button" onClick={() => onChange({ city: slug })}>
                    {s.city} <span className={styles.chipN}>{fmtNum(s.openings)}</span>
                  </button>
                </li>
              ) : null;
            })}
          </ul>
        </>
      ) : null}
      {drops.length ? (
        <ul className={styles.chips} aria-label="Drop a filter">
          {drops.map((d) => (
            <li key={d.label}>
              <button type="button" onClick={() => onChange(d.patch)}>
                <span className="vh">Drop </span>
                {d.label} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
