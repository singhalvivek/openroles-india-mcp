/**
 * Everything a public request passes before it does any work (docs/PUBLIC-SITE.md, Flow 2):
 * maintenance, blocked callers, and the rate limits per caller and channel from the settings.
 * A caller is known only by a salted hash of its IP address; the address itself is never kept.
 */
import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { today, upstashEnv, type Kv } from "./kv.ts";
import type { Settings } from "./settings.ts";

/** mcp: tool calls; setup: every other MCP message (initialize, tools/list, notifications); web: the website's search. */
export type Channel = "mcp" | "setup" | "web";
export type GateResult = { ok: true; caller: string } | { ok: false; status: 403 | 429 | 503; message: string; retryAfter?: number };
/** Counts calls per key in a minute window and, when given, a day window. retryAfter: seconds until a refused key may call again. */
export interface Limiter {
  limit(key: string, windows: { perMinute: number; perDay?: number }): Promise<{ ok: boolean; retryAfter: number }>;
}

const MINUTE = 60_000;
const DAY = 86_400_000;

/**
 * The caller: SHA-256 of its IP address and a server salt, first 16 hex characters. The address
 * is the one the host saw (Vercel sets x-real-ip and x-forwarded-for itself, so a client cannot
 * choose them); with neither, every caller shares the key of "unknown".
 */
export function callerKey(headers: Headers, salt: string): string {
  const ip = headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(`${callerAddress(ip)}\n${salt}`).digest("hex").slice(0, 16);
}

/**
 * The part of an address that names one caller: an IPv4 address whole, an IPv6 address by its
 * first 64 bits. A home or a server is given a whole IPv6 /64 and can use any address in it, so
 * counting full IPv6 addresses would let one caller step around every limit.
 */
export function callerAddress(ip: string): string {
  const bare = ip.replace(/^\[|\](:\d+)?$/g, "").split("%")[0]!.toLowerCase();
  const v4 = bare.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1]!;
  if (!bare.includes(":")) return bare;
  // A dotted tail (64:ff9b::192.0.2.1) is the last two groups.
  const hex = bare.replace(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/, (_, a, b, c, d) => `${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`);
  const [head = "", tail] = hex.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Sliding windows in memory, exact (a log of call times): tests and local runs, or one server without Redis. */
export class MemoryLimiter implements Limiter {
  #calls = new Map<string, number[]>();
  constructor(private readonly now: () => number = Date.now) {}

  async limit(key: string, w: { perMinute: number; perDay?: number }) {
    const now = this.now();
    const windows: [string, number, number][] = [[`${key}:m`, w.perMinute, MINUTE]];
    if (w.perDay != null) windows.push([`${key}:d`, w.perDay, DAY]);
    let retryAfter = 0;
    for (const [k, max, span] of windows) {
      const calls = (this.#calls.get(k) ?? []).filter((t) => t > now - span);
      this.#calls.set(k, calls);
      if (calls.length >= max) retryAfter = Math.max(retryAfter, Math.ceil(((calls[calls.length - max] ?? now) + span - now) / 1000), 1);
    }
    if (retryAfter) return { ok: false, retryAfter };
    for (const [k] of windows) this.#calls.get(k)!.push(now);
    return { ok: true, retryAfter: 0 };
  }
}

/**
 * Upstash's sliding windows (keys rl:{channel}:{caller}:m and :d). The limits come from the
 * settings and can change at any time, so there is one limiter per limit and window size.
 */
class UpstashLimiter implements Limiter {
  #byRate = new Map<string, Ratelimit>();
  constructor(private readonly redis: Redis) {}

  #limiter(tokens: number, window: "1 m" | "1 d") {
    const k = `${tokens}/${window}`;
    let rl = this.#byRate.get(k);
    if (!rl) this.#byRate.set(k, (rl = new Ratelimit({ redis: this.redis, limiter: Ratelimit.slidingWindow(tokens, window), prefix: "rl", analytics: false, enableTelemetry: false })));
    return rl;
  }
  async limit(key: string, w: { perMinute: number; perDay?: number }) {
    const windows: [number, "1 m" | "1 d", string][] = [[w.perMinute, "1 m", "m"]];
    if (w.perDay != null) windows.push([w.perDay, "1 d", "d"]);
    for (const [tokens, window, suffix] of windows) {
      const r = await this.#limiter(tokens, window).limit(`${key}:${suffix}`);
      if (!r.success) return { ok: false, retryAfter: Math.max(1, Math.ceil((r.reset - Date.now()) / 1000)) };
    }
    return { ok: true, retryAfter: 0 };
  }
}

/** Upstash when its credentials are set, else memory (which counts per server instance only). */
export function openLimiter(env: Record<string, string | undefined> = process.env): Limiter {
  const u = upstashEnv(env);
  return u ? new UpstashLimiter(new Redis({ url: u.url, token: u.token, enableTelemetry: false })) : new MemoryLimiter();
}

const WHAT: Record<Channel, string> = { mcp: "tool calls", setup: "MCP messages", web: "searches" };
const limitText = (w: { perMinute: number; perDay?: number }) => `${w.perMinute} a minute${w.perDay != null ? ` and ${w.perDay} a day` : ""}`;

/** Callers already counted as limited today, per Kv, so a caller hammering past its limit costs no Redis commands. */
const noted = new WeakMap<Kv, Set<string>>();

/**
 * Counts a refused caller once a day for `npm run admin -- status` ("callers limited today"): a
 * marker under the caller's key, gone in two days, makes the count distinct across servers; the
 * count itself (usage:{date}:limited_callers) holds no caller keys.
 */
async function noteLimited(kv: Kv, caller: string, now: number) {
  const day = today(now);
  const seen = noted.get(kv) ?? new Set<string>();
  noted.set(kv, seen);
  if (seen.has(`${day}:${caller}`)) return;
  if (seen.size > 10_000) seen.clear();
  seen.add(`${day}:${caller}`);
  try {
    if (await kv.set(`limited:${day}:${caller}`, "1", { ex: 2 * 86_400, nx: true })) await kv.incr(`usage:${day}:limited_callers`, 90 * 86_400);
  } catch (e) {
    console.error(`openroles gate: limited caller not counted (${(e as Error).message})`);
  }
}

/** May this caller make one more call on this channel? Checked before any database work. */
export async function gate(
  deps: { settings: () => Promise<Settings>; kv: Kv; limiter: Limiter; now?: () => number },
  caller: string,
  channel: Channel,
): Promise<GateResult> {
  const s = await deps.settings();
  if (s.maintenance.on) return { ok: false, status: 503, message: s.maintenance.notice || "Down for maintenance; try again later." };
  if (Object.hasOwn(s.blocked, caller)) return { ok: false, status: 403, message: `This caller (${caller}) is blocked.` };
  const w = s.limits[channel];
  const r = await deps.limiter.limit(`${channel}:${caller}`, w);
  if (r.ok) return { ok: true, caller };
  await noteLimited(deps.kv, caller, (deps.now ?? Date.now)());
  return { ok: false, status: 429, message: `Too many ${WHAT[channel]}: the limit is ${limitText(w)} per caller. Try again in ${r.retryAfter} s.`, retryAfter: r.retryAfter };
}
