/**
 * The public site's settings, in the Postgres `settings` table (docs/PUBLIC-SITE.md, "Settings"):
 * maintenance, rate limits, blocked callers. Changed by `npm run admin` or the Supabase table
 * editor, so they change without a redeploy; each server reads them at most once a minute.
 */
import type { Db } from "./db.ts";

export interface Limits {
  mcp: { perMinute: number; perDay: number };
  setup: { perMinute: number };
  web: { perMinute: number; perDay: number };
}
export interface Settings {
  maintenance: { on: boolean; notice: string };
  limits: Limits;
  blocked: Record<string, string>;
}
export const DEFAULT_SETTINGS: Settings = {
  maintenance: { on: false, notice: "" },
  limits: { mcp: { perMinute: 10, perDay: 400 }, setup: { perMinute: 300 }, web: { perMinute: 10, perDay: 400 } },
  blocked: {},
};
export type SettingKey = keyof Settings;

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A stored value over its default, field by field: a field missing or of the wrong type keeps the default. */
function over<T>(dflt: T, v: unknown): T {
  if (isPlain(dflt)) return (isPlain(v) ? Object.fromEntries(Object.entries(dflt).map(([k, d]) => [k, over(d, v[k])])) : { ...dflt }) as T;
  if (typeof dflt === "number") return (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : dflt) as T;
  return (typeof v === typeof dflt ? v : dflt) as T;
}

/** Stored rows over the defaults, so a partial row (say only limits.mcp.perMinute) keeps every other default. */
export function mergeSettings(rows: { key: string; value: unknown }[]): Settings {
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const blocked = stored.get("blocked");
  return {
    maintenance: over(DEFAULT_SETTINGS.maintenance, stored.get("maintenance")),
    limits: over(DEFAULT_SETTINGS.limits, stored.get("limits")),
    blocked: isPlain(blocked) ? Object.fromEntries(Object.entries(blocked).map(([k, r]) => [k, String(r ?? "")])) : {},
  };
}

/** The settings as stored now, over the defaults. */
export async function readSettings(db: Db): Promise<Settings> {
  return mergeSettings(await db.query<{ key: string; value: unknown }>(`select key, value from settings`));
}

/** Replaces one setting (the owner login only: the website's login cannot write). */
export async function writeSetting<K extends SettingKey>(db: Db, key: K, value: Settings[K]) {
  await db.query(
    `insert into settings (key, value, updated_at) values ($1, $2::jsonb, now())
     on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value)],
  );
}

/**
 * The settings, read at most once per ttlMs (default a minute) per server instance, so a public
 * request costs no extra query. A failed read keeps the last good settings (the defaults if there
 * are none yet) until the next try: a database that cannot be read fails the request anyway.
 */
export function settingsReader(db: Db, ttlMs = 60_000): () => Promise<Settings> {
  let value: Settings | null = null;
  let at = 0;
  let pending: Promise<Settings> | null = null;
  return () => {
    if (value && Date.now() - at < ttlMs) return Promise.resolve(value);
    pending ??= readSettings(db)
      .catch((e: unknown) => {
        console.error(`openroles settings: not read (${(e as Error).message}); using the last good ones or the defaults`);
        return value ?? mergeSettings([]);
      })
      .then((s) => {
        value = s;
        at = Date.now();
        pending = null;
        return s;
      });
    return pending;
  };
}
