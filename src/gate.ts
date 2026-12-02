/** Contract stub (docs/PUBLIC-SITE.md): replaced by the core build. */
import type { Kv } from "./kv.ts";
import type { Settings } from "./settings.ts";

export type Channel = "mcp" | "setup" | "web";
export type GateResult = { ok: true; caller: string } | { ok: false; status: 403 | 429 | 503; message: string; retryAfter?: number };
/** Counts calls per key in windows; the core build decides the implementation (Upstash or memory). */
export interface Limiter {
  limit(key: string, windows: { perMinute: number; perDay?: number }): Promise<{ ok: boolean; retryAfter: number }>;
}
export function callerKey(_headers: Headers, _salt: string): string {
  throw new Error("not built yet: see docs/PUBLIC-SITE.md");
}
export function gate(_deps: { settings: () => Promise<Settings>; kv: Kv; limiter: Limiter }, _caller: string, _channel: Channel): Promise<GateResult> {
  throw new Error("not built yet: see docs/PUBLIC-SITE.md");
}
