/**
 * The small Redis surface the public site and the refresh use (docs/PUBLIC-SITE.md, "Upstash keys
 * and budget"): Upstash over its REST API when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
 * are set, else an in-memory copy with the same behaviour (tests, local runs). Redis holds only
 * short-lived or counted things; Postgres stays the store of record.
 */
import { Redis } from "@upstash/redis";

export interface Kv {
  get(k: string): Promise<string | null>;
  /** True when written; with nx, false when the key already exists. ex: expiry in seconds. */
  set(k: string, v: string, opts?: { ex?: number; nx?: boolean }): Promise<boolean>;
  del(k: string): Promise<void>;
  /** Adds one; ex: an expiry for a key named by date (set when the key is first counted). */
  incr(k: string, ex?: number): Promise<number>;
  zincrby(k: string, by: number, member: string, ex?: number): Promise<void>;
  /** The n highest-scored members, highest first. */
  ztop(k: string, n: number): Promise<{ member: string; score: number }[]>;
}

/** The index's version, the refresh's finish time: part of every cache key, so a refresh retires old answers. */
export const INDEX_VERSION = "index:version";
/** Held by a running refresh, so two never overlap (a scheduled one and a manual rerun). */
export const REFRESH_LOCK = "lock:refresh";
/** Held by a running pass of the career-site reader (src/sites/refresh.ts): its own, so it runs beside the ATS refresh. */
export const SITES_LOCK = "lock:sites";

/** Today in India (YYYY-MM-DD): the day usage is counted by. */
export const today = (t = Date.now()) => new Date(t + 330 * 60_000).toISOString().slice(0, 10);

/** Upstash's REST address and token, or null when either is missing (an empty secret counts as missing). */
export function upstashEnv(env: Record<string, string | undefined> = process.env): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  return url && token ? { url, token } : null;
}

export function openKv(env: Record<string, string | undefined> = process.env): Kv {
  const u = upstashEnv(env);
  // Values stay strings: the callers store JSON text and parse it themselves.
  return u ? new UpstashKv(new Redis({ url: u.url, token: u.token, automaticDeserialization: false, enableTelemetry: false })) : new MemoryKv();
}

/** Upstash. The free plan counts commands, so an expiry is set once per key by each server, not on every count. */
class UpstashKv implements Kv {
  #expiring = new Set<string>();
  constructor(private readonly redis: Redis) {}

  async get(k: string) {
    return (await this.redis.get<string>(k)) ?? null;
  }
  async set(k: string, v: string, o: { ex?: number; nx?: boolean } = {}) {
    const r =
      o.ex && o.nx
        ? await this.redis.set(k, v, { ex: o.ex, nx: true })
        : o.ex
          ? await this.redis.set(k, v, { ex: o.ex })
          : o.nx
            ? await this.redis.set(k, v, { nx: true })
            : await this.redis.set(k, v);
    return r === "OK";
  }
  async del(k: string) {
    await this.redis.del(k);
  }
  /** Whether this server still has to set k's expiry; true once per key. */
  #firstTouch(k: string, ex?: number) {
    if (!ex || this.#expiring.has(k)) return false;
    if (this.#expiring.size > 1000) this.#expiring.clear();
    this.#expiring.add(k);
    return true;
  }
  async incr(k: string, ex?: number) {
    if (!this.#firstTouch(k, ex)) return this.redis.incr(k);
    const [n] = await this.redis.pipeline().incr(k).expire(k, ex!).exec<[number, number]>();
    return n;
  }
  async zincrby(k: string, by: number, member: string, ex?: number) {
    if (!this.#firstTouch(k, ex)) return void (await this.redis.zincrby(k, by, member));
    await this.redis.pipeline().zincrby(k, by, member).expire(k, ex!).exec();
  }
  async ztop(k: string, n: number) {
    const flat = await this.redis.zrange<string[]>(k, 0, n - 1, { rev: true, withScores: true });
    const out: { member: string; score: number }[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) out.push({ member: String(flat[i]), score: Number(flat[i + 1]) });
    return out;
  }
}

/** The same in memory, for tests and local runs; `now` is the clock expiries are judged by. */
export class MemoryKv implements Kv {
  #strings = new Map<string, { v: string; until: number }>();
  #zsets = new Map<string, { m: Map<string, number>; until: number }>();
  constructor(private readonly now: () => number = Date.now) {}

  #live<T extends { until: number }>(map: Map<string, T>, k: string): T | undefined {
    const e = map.get(k);
    if (e && e.until <= this.now()) map.delete(k);
    return e && e.until > this.now() ? e : undefined;
  }
  #until(ex?: number) {
    return ex ? this.now() + ex * 1000 : Infinity;
  }
  async get(k: string) {
    return this.#live(this.#strings, k)?.v ?? null;
  }
  async set(k: string, v: string, o: { ex?: number; nx?: boolean } = {}) {
    if (o.nx && (this.#live(this.#strings, k) || this.#live(this.#zsets, k))) return false;
    this.#zsets.delete(k);
    this.#strings.set(k, { v, until: this.#until(o.ex) });
    return true;
  }
  async del(k: string) {
    this.#strings.delete(k);
    this.#zsets.delete(k);
  }
  async incr(k: string, ex?: number) {
    const e = this.#live(this.#strings, k);
    const n = Number(e?.v ?? 0) + 1;
    this.#strings.set(k, { v: String(n), until: e?.until ?? this.#until(ex) });
    return n;
  }
  async zincrby(k: string, by: number, member: string, ex?: number) {
    const e = this.#live(this.#zsets, k) ?? { m: new Map<string, number>(), until: this.#until(ex) };
    e.m.set(member, (e.m.get(member) ?? 0) + by);
    this.#zsets.set(k, e);
  }
  async ztop(k: string, n: number) {
    const m = this.#live(this.#zsets, k)?.m ?? new Map<string, number>();
    return [...m]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))
      .slice(0, n)
      .map(([member, score]) => ({ member, score }));
  }
}
